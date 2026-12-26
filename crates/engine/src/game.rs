//! Finds the game that the player has installed. The launcher brings none.

use std::collections::VecDeque;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// How deep below a disk or the home folder games are looked for, such as
/// `Games/title/drive_c/Program Files/Publisher/Title`.
const DEPTH: usize = 7;
const PATIENCE: Duration = Duration::from_secs(20);
/// Folders of systems and tools, which are large and contain no games.
const SKIPPED: [&str; 8] = [
    "windows",
    "$recycle.bin",
    "system volume information",
    "appdata",
    "node_modules",
    "proc",
    "sys",
    "dev",
];

/// The file in this folder. Windows does not care about capital letters, so a
/// game copied to Linux can have others.
pub fn file_in(directory: &Path, file: &Path) -> Option<PathBuf> {
    let exact = directory.join(file);
    if exact.is_file() {
        return Some(exact);
    }
    let name = file.file_name()?.to_str()?;
    let entries = fs::read_dir(exact.parent()?).ok()?.flatten();
    let mut same = entries.filter(|entry| entry.file_name().eq_ignore_ascii_case(name));
    same.next().map(|entry| entry.path())
}

/// Looks through the disks of this computer for a folder with this file.
pub fn search(file: &Path) -> Option<PathBuf> {
    search_in(roots(), file, PATIENCE)
}

/// The folders near the top of `roots` come first, because games are rarely
/// deep, and the likely places come before whole disks.
fn search_in(roots: Vec<PathBuf>, file: &Path, patience: Duration) -> Option<PathBuf> {
    let end = Instant::now() + patience;
    let first = file.components().next()?.as_os_str().to_str()?;
    for root in roots {
        let mut waiting = VecDeque::from([(root, 0)]);
        while let Some((directory, depth)) = waiting.pop_front() {
            if Instant::now() > end {
                return None;
            }
            // Many folders belong to others and cannot be read.
            for entry in fs::read_dir(&directory).into_iter().flatten().flatten() {
                let name = entry.file_name();
                if name.eq_ignore_ascii_case(first) && file_in(&directory, file).is_some() {
                    return Some(directory);
                }
                // A link is no folder here, so there are no circles.
                let is_folder = entry.file_type().is_ok_and(|kind| kind.is_dir());
                let name = name.to_string_lossy();
                let is_skipped = name.starts_with('.')
                    || SKIPPED
                        .iter()
                        .any(|skipped| name.eq_ignore_ascii_case(skipped));
                if is_folder && !is_skipped && depth < DEPTH {
                    waiting.push_back((entry.path(), depth + 1));
                }
            }
        }
    }
    None
}

fn variable(name: &str) -> Option<PathBuf> {
    let value = std::env::var_os(name).filter(|value| !value.is_empty());
    value.map(PathBuf::from)
}

#[cfg(windows)]
fn roots() -> Vec<PathBuf> {
    let disks = disks();
    let likely = [
        r"Games",
        r"SteamLibrary\steamapps\common",
        r"Program Files (x86)\Steam\steamapps\common",
        r"Program Files (x86)\Rockstar Games",
        r"Program Files\Rockstar Games",
    ];
    let likely = disks
        .iter()
        .flat_map(|disk| likely.map(|folder| disk.join(folder)));
    let home = variable("USERPROFILE");
    likely.chain(home).chain(disks.iter().cloned()).collect()
}

/// The disks in this computer. One in the network could take minutes.
#[cfg(windows)]
#[allow(unsafe_code)]
fn disks() -> Vec<PathBuf> {
    use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
    /// `DRIVE_REMOVABLE` and `DRIVE_FIXED`.
    const LOCAL: [u32; 2] = [2, 3];

    // A and B were floppy disks, which make noise.
    let names = (b'C'..=b'Z').map(|letter| format!("{}:\\", char::from(letter)));
    let is_local = |name: &String| {
        let text: Vec<u16> = name.encode_utf16().chain([0]).collect();
        // SAFETY: the text ends with a zero and lives until the call returns.
        LOCAL.contains(&unsafe { GetDriveTypeW(text.as_ptr()) })
    };
    names.filter(is_local).map(PathBuf::from).collect()
}

#[cfg(not(windows))]
fn roots() -> Vec<PathBuf> {
    let home = variable("HOME");
    let likely = [
        "Games",
        ".wine/drive_c",
        ".steam/steam/steamapps/common",
        ".local/share/Steam/steamapps/common",
        ".var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common",
        ".local/share/bottles/bottles",
        "",
    ];
    let own = home
        .iter()
        .flat_map(|home| likely.map(|folder| home.join(folder)));
    let prefix = variable("WINEPREFIX").map(|prefix| prefix.join("drive_c"));
    let user = variable("USER").unwrap_or_default();
    let disks = [
        Path::new("/run/media").join(&user),
        Path::new("/media").join(&user),
        "/mnt".into(),
    ];
    prefix.into_iter().chain(own).chain(disks).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_game_is_found_wherever_it_is() {
        let disk = tempfile::tempdir().unwrap();
        let put = |path: &str| {
            let path = disk.path().join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, "").unwrap();
        };
        let search = |file: &str, patience| {
            let found = search_in(vec![disk.path().into()], Path::new(file), patience)?;
            let found = found.strip_prefix(disk.path()).unwrap();
            Some(found.to_string_lossy().replace('\\', "/"))
        };
        put("Windows/title.exe");
        put(".cache/title.exe");
        assert_eq!(search("title.exe", PATIENCE), None);
        put("Program Files/Publisher/Title/TITLE.EXE");
        put("Tools/bin/other.txt");
        put("Old/copy/of/the/Title/title.exe");
        let expected = Some("Program Files/Publisher/Title".into());
        assert_eq!(search("title.exe", PATIENCE), expected);
        put("Other/bin/start.exe");
        assert_eq!(search("bin/start.exe", PATIENCE), Some("Other".into()));
        assert_eq!(search("title.exe", Duration::ZERO), None);
    }
}
