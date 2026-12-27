//! The game that the player has installed. The launcher brings none and does
//! not look for it on the disks.

use std::fs;
use std::path::{Path, PathBuf};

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
