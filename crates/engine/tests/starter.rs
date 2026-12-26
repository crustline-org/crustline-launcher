//! A game that a program of the server owner starts. Both are shell scripts.
#![cfg(target_os = "linux")]

use std::cell::RefCell;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use crustline_launcher_engine::{Code, Engine, Problem, Settings, Stage};
use serde_json::{Value, json};
use tempfile::TempDir;

const SERVER: &str = "0707070707070707070707070707070707070707070707070707070707070707";
const DESCRIPTION: &str = r#"<Game><ExecutableList>
    <Executable Name="title.exe" TargetDeviceFamily="Scarlett" />
    </ExecutableList><ShellVisuals DefaultDisplayName="My Game" /></Game>"#;

struct Computer(TempDir);

impl Computer {
    /// Has everything but the starter.
    fn new() -> Self {
        let this = Self(tempfile::tempdir().unwrap());
        this.write("game/MicrosoftGame.Config", DESCRIPTION);
        this.write("game/title.exe", "");
        this.write("layer-1/layer.sh", "");
        this.write("client/client.dll", "");
        this.write("brand/brand.json", &brand().to_string());
        this
    }

    fn write(&self, file: &str, text: &str) {
        let path = self.0.path().join(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, text).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
    }

    fn path(&self, file: &str) -> String {
        self.0.path().join(file).display().to_string()
    }

    async fn engine(&self) -> Engine {
        let path = self.0.path();
        let open = Engine::open_with(&path.join("brand"), path, &path.join("data"), None);
        let engine = open.unwrap();
        let settings = Settings {
            nickname: "Alex_Rivers".into(),
            game_directory: Some(path.join("game")),
            ..Settings::default()
        };
        engine.change_settings(&settings).await.unwrap();
        engine.create_player().await.unwrap();
        engine
    }

    async fn play(&self, server: Option<&str>, script: &str) -> (Vec<Stage>, Result<(), Problem>) {
        self.write("starter/start.sh", &format!("#!/bin/sh\n{script}"));
        let stages = RefCell::new(Vec::new());
        let on_stage = |stage| stages.borrow_mut().push(stage);
        let engine = match Path::new(&self.path("data/com.example.launcher")).exists() {
            true => self.reopen(),
            false => self.engine().await,
        };
        let played = engine.play(server, false, on_stage).await;
        (stages.into_inner(), played)
    }

    fn reopen(&self) -> Engine {
        let path = self.0.path();
        Engine::open_with(&path.join("brand"), path, &path.join("data"), None).unwrap()
    }

    fn history(&self) -> Value {
        let file = self.path("data/com.example.launcher/history.json");
        serde_json::from_slice(&fs::read(file).unwrap()).unwrap()
    }
}

fn brand() -> Value {
    json!({
        "name": "Example", "id": "com.example.launcher", "network": "0011223344556677",
        "game": { "id": "org.example.game", "start": {
            "kind": "layer",
            "starter": {
                "program": "starter/start.sh", "arguments": ["--extra", "1"],
                "client": { "file": "client/client.dll", "argument": "--client" },
            },
            "layers": [{
                "name": "Layer", "program": "layer/layer.sh", "unpacked": true,
                "arguments": ["run", "{game}"], "modules_variable": "LAYER_MODULES",
                "environment": { "LAYER_HOME": "{home}" },
            }],
        } },
    })
}

#[tokio::test]
async fn the_starter_gets_what_was_found() {
    let computer = Computer::new();
    let script = r#"
        printf '%s\n' "$@" "$LAYER_HOME" > "$0.seen"
        echo finding; echo signing-in; echo starting; echo running; echo starting; echo running
    "#;
    let (stages, played) = computer.play(Some(SERVER), script).await;
    played.unwrap();
    assert_eq!(stages, [Stage::SigningIn, Stage::Starting, Stage::Running]);
    let seen = fs::read_to_string(computer.path("starter/start.sh.seen")).unwrap();
    let title = computer.path("game/title.exe");
    #[rustfmt::skip]
    let expected = [
        "--network", "0011223344556677", "--game", "org.example.game", "--title", &title,
        "--nickname", "Alex_Rivers", "--client", &computer.path("client/client.dll"),
        "--mods-variable", "LAYER_MODULES", "--join", SERVER, "--extra", "1", "--report", "--",
        &computer.path("layer-1/layer.sh"), "run", &title, &computer.path("layer-1"),
    ];
    assert_eq!(seen.lines().collect::<Vec<_>>(), expected);
    assert!(computer.history()["played"][SERVER].is_u64());

    let installed = computer.reopen().installed(false).await.unwrap();
    assert!(installed.is_complete);
    assert_eq!(installed.games[0].name, "My Game");

    // Without a server, the player chooses in the game.
    let (stages, played) = computer.play(None, script).await;
    played.unwrap();
    assert_eq!(stages.last(), Some(&Stage::Running));
    let seen = fs::read_to_string(computer.path("starter/start.sh.seen")).unwrap();
    assert!(!seen.contains("--join"));
}

#[tokio::test]
async fn problems_of_the_starter_are_told_apart() {
    let computer = Computer::new();
    let ban = "you are banned from this server: spam";
    let refused = format!("echo finding; echo 'problem refused {ban}'; exit 1");
    let (stages, played) = computer.play(Some(SERVER), &refused).await;
    assert_eq!(stages, [Stage::SigningIn]);
    assert_eq!(played.unwrap_err(), Problem::new(Code::Refused, ban));
    assert_eq!(computer.history()["bans"][SERVER]["text"], ban);
    assert!(computer.history()["played"].as_object().unwrap().is_empty());

    let (_, played) = computer
        .play(None, "echo 'no such layer' >&2; exit 2")
        .await;
    let problem = played.unwrap_err();
    assert_eq!(problem.code, Code::GameFailed);
    assert!(problem.detail.contains("no such layer"), "{problem}");

    // Something that the game leaves behind holds the output open.
    let (_, played) = computer.play(None, "echo running; sleep 60 & exit 3").await;
    assert_eq!(played.unwrap_err().code, Code::GameFailed);

    fs::remove_file(computer.path("client/client.dll")).unwrap();
    let (_, played) = computer.play(None, "").await;
    assert_eq!(played.unwrap_err().code, Code::ModuleMissing);
}
