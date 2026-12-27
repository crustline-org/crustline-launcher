//! What the launcher remembers by itself: favourites, visits, bans and the game. Contains no
//! secret, and is lost without harm.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use anyhow::Result;
use crustline_net::private_file;
use serde::{Deserialize, Serialize};

/// How a node begins its answer to a banned player. The protocol has no field
/// for it yet, so another refusal is not remembered.
const BANNED: &str = "you are banned from this server";

/// Servers are named by their ServerIDs, times are in Unix milliseconds.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct History {
    pub favourites: BTreeSet<String>,
    pub played: BTreeMap<String, u64>,
    pub bans: BTreeMap<String, Ban>,
    /// Where games were found. The player may have chosen another folder in the
    /// settings.
    pub games: Vec<PathBuf>,
    /// Programs of layers that were found outside the usual folders.
    pub layers: Vec<PathBuf>,
    /// Files of the multiplayer modules that were found, by the names of the
    /// modules, the newest first.
    pub clients: BTreeMap<String, Vec<PathBuf>>,
    /// When the disks were looked through last.
    pub searched: u64,
}

/// The last answer of a server to a banned player. Only the next visit shows
/// whether the ban is over.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Ban {
    pub text: String,
    pub at: u64,
}

impl History {
    pub fn read(path: &Path) -> Self {
        let read = fs::read(path).ok();
        let read = read.and_then(|bytes| serde_json::from_slice(&bytes).ok());
        read.unwrap_or_default()
    }

    pub fn write(&self, path: &Path) -> Result<()> {
        private_file::write(path, &serde_json::to_vec_pretty(self)?)
    }

    pub fn set_favourite(&mut self, server: &str, is_favourite: bool) {
        if is_favourite {
            self.favourites.insert(server.into());
        } else {
            self.favourites.remove(server);
        }
    }

    pub fn admitted(&mut self, server: &str, now: u64) {
        self.played.insert(server.into(), now);
        self.bans.remove(server);
    }

    pub fn refused(&mut self, server: &str, text: &str, now: u64) {
        if text.starts_with(BANNED) {
            let text = text.into();
            self.bans.insert(server.into(), Ban { text, at: now });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_ban_is_remembered_until_the_server_opens_again() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("history.json");
        let mut history = History::read(&path);
        history.refused("a", "the token has expired", 1);
        assert_eq!(history, History::default());
        history.refused("a", "you are banned from this server: spam", 2);
        history.set_favourite("b", true);
        history.write(&path).unwrap();
        let mut history = History::read(&path);
        assert_eq!(history.bans["a"].at, 2);
        assert!(history.favourites.contains("b"));
        history.admitted("a", 3);
        assert!(history.bans.is_empty());
        assert_eq!(history.played["a"], 3);
    }
}
