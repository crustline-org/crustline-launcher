//! Everything a Crustline launcher does, without a window.
//!
//! The application in `src-tauri` only passes calls on to [`Engine`]. A
//! launcher with another interface can use this library in the same way.

pub mod brand;
mod engine;
mod game;
mod history;
mod layers;
mod module;
mod play;
mod problem;
mod protection;
mod servers;
mod service;
mod settings;
mod text;

pub use engine::{Engine, Player, PlayerState};
pub use layers::Shown as Layer;
pub use play::Stage;
pub use problem::{Code, Problem};
pub use servers::{Fit, List, Server};
pub use service::{Service, Wanted, Window};
pub use settings::Settings;
