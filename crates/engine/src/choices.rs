//! What the player has chosen in the layer's own launcher. That launcher tells
//! the layer, so this one has to do the same.

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Deserialize;
use serde_json::Value;

/// How a layer means that nothing was chosen.
const NOTHING: &str = "default";
/// No file with choices is this long.
const MAX_FILE: u64 = 1024 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Choices {
    /// JSON, in the folder of Windows for the settings of programs.
    pub file: PathBuf,
    pub values: Vec<Choice>,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Choice {
    /// Where the value is in the file, such as `launch.resolution`.
    pub field: String,
    /// The value follows this argument.
    #[serde(default)]
    pub argument: Option<String>,
    #[serde(default)]
    pub variable: Option<String>,
    /// If the player has chosen nothing. `{screen}` is the size of the screen.
    #[serde(default)]
    pub usual: Option<String>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Chosen {
    pub arguments: Vec<OsString>,
    pub variables: Vec<(String, OsString)>,
}

impl Choices {
    pub fn of_this_computer(&self) -> Chosen {
        let folder = std::env::var_os("APPDATA").map(PathBuf::from);
        self.read(folder.as_deref(), screen::size())
    }

    /// Without the file, or with one that makes no sense, nothing was chosen.
    fn read(&self, folder: Option<&Path>, screen: Option<(u32, u32)>) -> Chosen {
        let file = folder.map(|folder| folder.join(&self.file));
        let file = file.filter(|file| file.metadata().is_ok_and(|file| file.len() <= MAX_FILE));
        let text = file.and_then(|file| fs::read(file).ok());
        let file: Value = text
            .and_then(|text| serde_json::from_slice(&text).ok())
            .unwrap_or_default();
        let screen = screen.map(|size| {
            let (width, height) = fit(size);
            format!("{width}x{height}")
        });
        let mut chosen = Chosen::default();
        for choice in &self.values {
            let value = value(&file, &choice.field).or_else(|| match choice.usual.as_deref() {
                Some("{screen}") => screen.clone(),
                usual => usual.map(Into::into),
            });
            let Some(value) = value else {
                continue;
            };
            if let Some(argument) = &choice.argument {
                chosen.arguments.push(argument.into());
                chosen.arguments.push(value.clone().into());
            }
            if let Some(variable) = &choice.variable {
                chosen.variables.push((variable.clone(), value.into()));
            }
        }
        chosen
    }
}

fn value(file: &Value, field: &str) -> Option<String> {
    let value = field
        .split('.')
        .try_fold(file, |value, name| value.get(name))?;
    let text = match value {
        Value::String(text) => text.trim().to_owned(),
        Value::Number(number) => number.to_string(),
        _ => return None,
    };
    // Something like an option or a second line is no value.
    let is_value = !text.is_empty() && text != NOTHING && !text.starts_with('-');
    (is_value && !text.contains(char::is_control)).then_some(text)
}

/// A console game needs much memory of the graphics card for each pixel.
fn fit((width, height): (u32, u32)) -> (u32, u32) {
    const WIDTH: u32 = 1920;
    const HEIGHT: u32 = 1200;
    let scale = (f64::from(WIDTH) / f64::from(width))
        .min(f64::from(HEIGHT) / f64::from(height))
        .min(1.0);
    let even = |length: u32| (f64::from(length) * scale / 2.0).round() as u32 * 2;
    (even(width), even(height))
}

mod screen {
    /// The main screen in pixels.
    #[cfg(windows)]
    #[allow(unsafe_code)]
    pub fn size() -> Option<(u32, u32)> {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN,
        };
        // SAFETY: the function only returns a number.
        let [width, height] = [SM_CXSCREEN, SM_CYSCREEN].map(|side| unsafe {
            let length = GetSystemMetrics(side);
            u32::try_from(length).ok().filter(|length| *length > 0)
        });
        width.zip(height)
    }

    #[cfg(not(windows))]
    pub fn size() -> Option<(u32, u32)> {
        None
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn the_player_decides_and_otherwise_the_brand() {
        let choices: Choices = serde_json::from_value(json!({
            "file": "layer/config.json",
            "values": [
                { "field": "launch.console", "argument": "--console", "usual": "small" },
                { "field": "launch.size", "variable": "SIZE", "usual": "{screen}" },
                { "field": "launch.budget", "argument": "--budget" },
            ],
        }))
        .unwrap();
        let folder = tempfile::tempdir().unwrap();
        fs::create_dir(folder.path().join("layer")).unwrap();
        let read = |text: &str| {
            fs::write(folder.path().join("layer/config.json"), text).unwrap();
            let chosen = choices.read(Some(folder.path()), Some((2560, 1440)));
            let arguments = chosen.arguments.iter().map(|text| text.to_str().unwrap());
            let size = chosen.variables[0].1.to_str().unwrap().to_owned();
            (arguments.collect::<Vec<_>>().join(" "), size)
        };
        let all = r#"{ "launch": { "console": "large", "size": "800x600", "budget": 4096 } }"#;
        assert_eq!(
            read(all),
            ("--console large --budget 4096".into(), "800x600".into())
        );
        let usual = ("--console small".into(), "1920x1080".into());
        for text in [
            r#"{ "launch": { "console": "default", "size": "default", "budget": null } }"#,
            r#"{ "launch": { "console": "--other", "size": ["1x1"], "budget": "" } }"#,
            "nonsense",
        ] {
            assert_eq!(read(text), usual);
        }
        let nothing = choices.read(None, None);
        assert_eq!(nothing.arguments, ["--console", "small"]);
        assert_eq!(nothing.variables, []);
    }

    #[test]
    fn large_screens_are_made_smaller() {
        assert_eq!(fit((1366, 768)), (1366, 768));
        assert_eq!(fit((1920, 1200)), (1920, 1200));
        assert_eq!(fit((3840, 2160)), (1920, 1080));
        assert_eq!(fit((2560, 1600)), (1920, 1200));
        assert_eq!(fit((3440, 1440)), (1920, 804));
    }
}
