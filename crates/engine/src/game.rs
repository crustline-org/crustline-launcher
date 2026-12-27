//! Finds the game and the layers that the player has installed. The launcher
//! brings none.

use std::collections::{HashSet, VecDeque};
use std::fs;
use std::ops::ControlFlow;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, Instant};

use crate::text::clean;

/// How deep below a disk or the home folder games are looked for, such as
/// `Games/title/drive_c/Program Files/Publisher/Title`.
const DEPTH: usize = 7;
const PATIENCE: Duration = Duration::from_secs(20);
/// For one folder, while the player waits.
const SHORT_PATIENCE: Duration = Duration::from_secs(5);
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

/// Describes itself in a game for an Xbox console, by a rule of Microsoft.
const DESCRIPTION: &str = "MicrosoftGame.Config";
/// No description is this long.
const MAX_DESCRIPTION: u64 = 1024 * 1024;
/// Games for this system need no layer.
const COMPUTER: &str = "PC";

/// By what a game is recognized.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Wanted {
    /// It has this file.
    File(PathBuf),
    /// It is for a console, whatever its name is, and says so itself.
    Console,
}

/// A game on this computer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Game {
    pub directory: PathBuf,
    /// As the game calls itself. Otherwise the name of its folder.
    pub name: String,
    pub program: PathBuf,
}

impl Wanted {
    fn file(&self) -> &Path {
        match self {
            Self::File(file) => file,
            Self::Console => Path::new(DESCRIPTION),
        }
    }

    /// The game in this folder.
    pub fn game_in(&self, directory: &Path) -> Option<Game> {
        let file = file_in(directory, self.file())?;
        let (name, program) = match self {
            Self::File(_) => (None, file),
            Self::Console => described(directory, &file)?,
        };
        let usual = || directory.file_name().unwrap_or_default().to_string_lossy();
        Some(Game {
            directory: directory.into(),
            name: name.unwrap_or_else(|| usual().into_owned()),
            program,
        })
    }
}

/// The name and the program of a game for a console.
fn described(directory: &Path, description: &Path) -> Option<(Option<String>, PathBuf)> {
    if fs::metadata(description).ok()?.len() > MAX_DESCRIPTION {
        return None;
    }
    let text = fs::read_to_string(description).ok()?;
    let document = roxmltree::Document::parse(text.trim_start_matches('\u{feff}')).ok()?;
    let all = |name: &'static str| {
        let nodes = document.descendants();
        nodes.filter(move |node| node.has_tag_name(name))
    };
    let program = all("Executable").find_map(|node| {
        let system = node.attribute("TargetDeviceFamily");
        let is_for_players = node.attribute("IsDevOnly") != Some("true");
        if system.is_none_or(|system| system == COMPUTER) || !is_for_players {
            return None;
        }
        let program = Path::new(node.attribute("Name")?);
        // The file comes from somewhere, and must not lead out of its folder.
        let is_inside = program
            .components()
            .all(|part| matches!(part, Component::Normal(_)));
        is_inside.then(|| file_in(directory, program))?
    })?;
    let name = all("ShellVisuals").find_map(|node| node.attribute("DefaultDisplayName"));
    // Games in several languages have only the number of a text here.
    let name = name.filter(|name| !name.trim().is_empty() && !name.starts_with("ms-resource:"));
    Some((name.map(clean), program))
}

/// Paths of the brand have the signs of Linux, and not every program for
/// Windows can read them.
pub fn join(directory: &Path, file: &Path) -> PathBuf {
    directory.join(file).components().collect()
}

/// The file in this folder. Windows does not care about capital letters, so a
/// game copied to Linux can have others.
pub fn file_in(directory: &Path, file: &Path) -> Option<PathBuf> {
    let exact = join(directory, file);
    if exact.is_file() {
        return Some(exact);
    }
    let name = file.file_name()?.to_str()?;
    let entries = fs::read_dir(exact.parent()?).ok()?.flatten();
    let mut same = entries.filter(|entry| entry.file_name().eq_ignore_ascii_case(name));
    same.next().map(|entry| entry.path())
}

/// What was found on the disks of this computer.
#[derive(Default)]
pub struct Found {
    /// Folders with a game. Those near the top of a disk come first.
    pub games: Vec<PathBuf>,
    pub files: Vec<PathBuf>,
}

/// Looks for all games and for all copies of these files at once, because each
/// look at the disks takes long.
/// Looks in the folders `near` first, also in those that are skipped otherwise.
pub fn search(wanted: Option<&Wanted>, files: &[&Path], near: Vec<PathBuf>) -> Found {
    let mut found = Found::default();
    let mut all: Vec<_> = wanted.iter().map(|wanted| wanted.file()).collect();
    let of_game = all.first().copied();
    all.extend(files);
    let roots = near.into_iter().chain(roots()).collect();
    look_around(roots, &all, PATIENCE, |folder, file| {
        if of_game == Some(file) {
            let game = wanted.and_then(|wanted| wanted.game_in(folder));
            found.games.extend(game.map(|game| game.directory));
        } else {
            found.files.extend(file_in(folder, file));
        }
        ControlFlow::Continue(())
    });
    found
}

/// The first copy of a file in a folder that the player has chosen, or below.
pub fn find_below<T>(
    folder: &Path,
    file: &Path,
    mut take: impl FnMut(&Path) -> Option<T>,
) -> Option<T> {
    let mut found = None;
    look_around(vec![folder.into()], &[file], SHORT_PATIENCE, |folder, _| {
        found = take(folder);
        match found {
            Some(_) => ControlFlow::Break(()),
            None => ControlFlow::Continue(()),
        }
    });
    found
}

/// Reports each folder with one of the files. The folders near the top of any
/// of the `roots` come first, because games are rarely deep. One large disk
/// must not take the time for the others.
fn look_around(
    roots: Vec<PathBuf>,
    files: &[&Path],
    patience: Duration,
    mut report: impl FnMut(&Path, &Path) -> ControlFlow<()>,
) {
    let end = Instant::now() + patience;
    let firsts = files.iter().filter_map(|file| {
        let first = file.components().next()?.as_os_str().to_str()?;
        Some((first, *file))
    });
    let firsts: Vec<_> = firsts.collect();
    let mut waiting: VecDeque<_> = roots.into_iter().map(|root| (root, 0)).collect();
    // Whole disks contain the likely places once more.
    let mut seen = HashSet::new();
    while let Some((directory, depth)) = waiting.pop_front() {
        if Instant::now() > end {
            return;
        }
        if !seen.insert(directory.clone()) {
            continue;
        }
        // Many folders belong to others and cannot be read.
        for entry in fs::read_dir(&directory).into_iter().flatten().flatten() {
            let name = entry.file_name();
            for (first, file) in &firsts {
                if name.eq_ignore_ascii_case(first)
                    && file_in(&directory, file).is_some()
                    && report(&directory, file).is_break()
                {
                    return;
                }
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

pub fn variable(name: &str) -> Option<PathBuf> {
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
            let mut found = Vec::new();
            let roots = vec![disk.path().into()];
            look_around(roots, &[Path::new(file)], patience, |folder, _| {
                let folder = folder.strip_prefix(disk.path()).unwrap();
                found.push(folder.to_string_lossy().replace('\\', "/"));
                ControlFlow::Continue(())
            });
            found
        };
        put("Windows/title.exe");
        put(".cache/title.exe");
        assert!(search("title.exe", PATIENCE).is_empty());
        put("Program Files/Publisher/Title/TITLE.EXE");
        put("Tools/bin/other.txt");
        put("Old/copy/of/the/Title/title.exe");
        let expected = ["Program Files/Publisher/Title", "Old/copy/of/the/Title"];
        assert_eq!(search("title.exe", PATIENCE), expected);
        put("Other/bin/start.exe");
        assert_eq!(search("bin/start.exe", PATIENCE), ["Other"]);
        assert!(search("title.exe", Duration::ZERO).is_empty());
    }

    #[test]
    fn a_deep_disk_does_not_hide_another_one() {
        let (deep, other) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        for (disk, path) in [(&deep, "a/b/c"), (&other, "Game")] {
            let folder = disk.path().join(path);
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("title.exe"), "").unwrap();
        }
        let mut found = Vec::new();
        let roots = vec![deep.path().into(), other.path().into(), deep.path().into()];
        look_around(roots, &[Path::new("title.exe")], PATIENCE, |folder, _| {
            found.push(folder.to_owned());
            ControlFlow::Continue(())
        });
        assert_eq!(
            found,
            [other.path().join("Game"), deep.path().join("a/b/c")]
        );
    }

    #[test]
    fn a_console_game_says_what_it_is() {
        let folder = tempfile::tempdir().unwrap();
        let game = |system: &str, program: &str, name: &str| {
            let text = format!(
                "\u{feff}<?xml version=\"1.0\" encoding=\"utf-8\"?>
                <Game configVersion=\"1\">
                  <ShellVisuals DefaultDisplayName=\"{name}\" />
                  <ExecutableList>
                    <Executable Name=\"tool.exe\" TargetDeviceFamily=\"{system}\" IsDevOnly=\"true\" />
                    <Executable Name=\"{program}\" TargetDeviceFamily=\"{system}\" />
                  </ExecutableList>
                </Game>"
            );
            fs::write(folder.path().join("microsoftgame.config"), text).unwrap();
            Wanted::Console.game_in(folder.path())
        };
        for file in ["tool.exe", "title.exe"] {
            fs::write(folder.path().join(file), "").unwrap();
        }
        let found = game("Scarlett", "Title.exe", "A &amp; B").unwrap();
        assert_eq!(found.name, "A & B");
        assert!(found.program.ends_with("title.exe") || found.program.ends_with("Title.exe"));
        let folder_name = folder.path().file_name().unwrap().to_string_lossy();
        let found = game("Scarlett", "title.exe", "ms-resource:Name").unwrap();
        assert_eq!(found.name, folder_name);
        // Starts without a layer.
        assert_eq!(game("PC", "title.exe", "A"), None);
        assert_eq!(game("Scarlett", "missing.exe", "A"), None);
        assert_eq!(game("Scarlett", "../title.exe", "A"), None);
        fs::write(folder.path().join("microsoftgame.config"), "<Game").unwrap();
        assert_eq!(Wanted::Console.game_in(folder.path()), None);
    }
}
