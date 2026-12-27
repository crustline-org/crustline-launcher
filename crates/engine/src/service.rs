//! The Crustline service of this computer. It holds the secret of the player,
//! so that the launcher never has it.

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use anyhow::Result as AnyResult;
use crustline_chip::keeper::Keeper;
use crustline_core::record::Network;

use crate::problem::Result;

/// The service, and the window in which the player handles their 24 words.
pub trait Service: Send + Sync {
    fn keeper(&self, network: Network) -> AnyResult<Keeper>;

    /// Opens the window, which runs as an administrator. May wait for the
    /// answer of the player to Windows.
    fn open_window(&self, wanted: &Wanted) -> Result<Box<dyn Window>>;

    /// Whether this computer has a TPM 2.0 chip, without which nobody plays.
    fn has_chip(&self) -> bool;
}

/// What the window has to do.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Wanted {
    pub network: Network,
    pub language: Option<String>,
    /// The service is missing or too old.
    pub install: bool,
    /// The launcher offers the player that it has held itself.
    pub is_move: bool,
}

pub trait Window: Send {
    /// Whether the player has written down or entered the 24 words. `None` if
    /// the window is still open after `patience`.
    fn wait(&self, patience: Duration) -> AnyResult<Option<bool>>;
}

/// `None` on systems without the service. There, the launcher keeps the secret
/// in a file. `program` is the folder with the launcher.
#[cfg_attr(not(windows), expect(unused_variables))]
pub fn of_this_system(program: &Path) -> Option<Arc<dyn Service>> {
    #[cfg(windows)]
    return Some(Arc::new(windows::Installed::new(program)));
    #[cfg(not(windows))]
    return None;
}

#[cfg(windows)]
mod windows {
    use std::path::{Path, PathBuf};
    use std::time::Duration;

    use anyhow::Result as AnyResult;
    use crustline_chip::keeper::Keeper;
    use crustline_chip::windows::elevated::{self, Declined, Opened, Request};
    use crustline_chip::windows::window::Closed;
    use crustline_client::device;
    use crustline_core::record::Network;

    use super::{Service, Wanted, Window};
    use crate::problem::{Code, Problem, Result};

    /// The program of the service, as the installer of the launcher brings it.
    const INSTALLER: &str = "crustline-chip.exe";

    pub struct Installed {
        installer: PathBuf,
    }

    impl Installed {
        pub fn new(program: &Path) -> Self {
            Self {
                installer: program.join(INSTALLER),
            }
        }
    }

    impl Service for Installed {
        fn keeper(&self, network: Network) -> AnyResult<Keeper> {
            Keeper::of_this_computer(network)
        }

        fn open_window(&self, wanted: &Wanted) -> Result<Box<dyn Window>> {
            if wanted.install && !self.installer.is_file() {
                return Err(Problem::new(
                    Code::ServiceMissing,
                    format_args!("{} is missing", self.installer.display()),
                ));
            }
            let request = Request {
                network: wanted.network,
                language: wanted.language.as_deref(),
                installer: wanted.install.then_some(self.installer.as_path()),
                is_move: wanted.is_move,
            };
            match elevated::open(&request) {
                Ok(opened) => Ok(Box::new(opened)),
                Err(error) if error.is::<Declined>() => Err(Code::Declined.into()),
                Err(error) => Err(error.into()),
            }
        }

        fn has_chip(&self) -> bool {
            device::this_computer().is_some()
        }
    }

    impl Window for Opened {
        fn wait(&self, patience: Duration) -> AnyResult<Option<bool>> {
            let closed = Opened::wait(self, patience)?;
            Ok(closed.map(|closed| closed == Closed::WithWords))
        }
    }
}
