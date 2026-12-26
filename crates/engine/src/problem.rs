//! What can go wrong, in a form that an interface can translate.

use std::fmt;

use serde::Serialize;

pub type Result<T, E = Problem> = std::result::Result<T, E>;

/// The interface has a text for each of these.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    /// The brand names no network.
    NotConfigured,
    NoPlayer,
    PlayerExists,
    /// The file of the player is damaged or belongs to another account of the
    /// computer. The recovery phrase brings the player back.
    PlayerUnreadable,
    WrongPhrase,
    WrongNickname,
    /// No Hub has answered.
    NoHub,
    /// The server cannot be found or does not answer.
    Unreachable,
    /// Something else answers at the address of the server.
    Impostor,
    /// The server does not let the player in and says why.
    Refused,
    /// The server lets in only computers with a chip that proves itself, which
    /// this launcher cannot use yet.
    DeviceRequired,
    /// The game of the player does not fit the server.
    DoesNotFit,
    /// It is not known whether it fits. The player can try it anyway.
    UnknownFit,
    GameMissing,
    GameFailed,
    /// No compatibility layer is installed, or the chosen one is gone.
    LayerMissing,
    /// Another game is being started or is running.
    Busy,
    Other,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Problem {
    pub code: Code,
    /// In English and for people who want to know more. A refusal and a game
    /// that does not fit are explained here.
    pub detail: String,
}

impl Problem {
    pub fn new(code: Code, detail: impl fmt::Display) -> Self {
        Self {
            code,
            detail: detail.to_string(),
        }
    }

    /// Keeps the whole chain of causes.
    pub fn from_error(code: Code, error: &anyhow::Error) -> Self {
        Self::new(code, format_args!("{error:#}"))
    }
}

impl From<Code> for Problem {
    fn from(code: Code) -> Self {
        Self::new(code, "")
    }
}

impl From<anyhow::Error> for Problem {
    fn from(error: anyhow::Error) -> Self {
        Self::from_error(Code::Other, &error)
    }
}

impl fmt::Display for Problem {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:?}: {}", self.code, self.detail)
    }
}

impl std::error::Error for Problem {}
