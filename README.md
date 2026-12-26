<p>
  <img src="docs/images/launcher.png" width="100%" alt="The launcher. A menu on the left, a list of eight example servers with flags, players and ping in the middle, and the selected server with a button to play on the right.">
</p>

# Crustline launcher

**A launcher for game servers on [Crustline](https://github.com/crustline-org/crustline-core).** Players see your servers, sign in without a password and start the game with one click.

Use it as it is, put your name and colours on it, or take only the parts you like. No service of ours stands between you and your players.

> [!IMPORTANT]
> **This is an early version.** The launcher finds servers, signs in and starts games in our automatic checks. Nobody has played a real game through it yet. See [what is missing](#what-is-missing).

## Install it

Download it from the [releases](https://github.com/crustline-org/crustline-launcher/releases):

| System | File |
|---|---|
| Windows 10 and 11 | `…_x64-setup.exe`. It needs no administrator. Windows warns about an unknown publisher, because the file is not signed yet |
| Debian 12, Ubuntu 22.04 and newer | `…_amd64.deb` |
| Other Linux systems | `…_amd64.AppImage`. Make it executable and open it |

**The game is yours.** The launcher contains no game and no compatibility layer, and downloads neither. It looks for those you have installed on your disks, and you can also choose them in the settings.

| Game | Windows | Linux |
|---|---|---|
| In a [compatibility layer](docs/branding.md#the-game), as set in this repository | Yes | Not yet, because the known layers are Windows programs |
| San Andreas Multiplayer | Yes | With [Wine](https://www.winehq.org) |
| A game with the Crustline library | Yes | Yes |

## What players get

- **No account.** The launcher creates a key on the computer. Every server recognizes the player by it, and no two servers see the same one.
- **24 words instead of "forgot password".** They bring the player to another computer.
- **The game is found by itself**, wherever it is on the computer.
- **A list that nobody can switch off.** It comes from several independent Hubs. Servers that the player knows work even if all Hubs are gone.
- **Favourites, recent servers and bans** at hand, and filters by language, mode and compatibility.
- **Clear answers.** A ban shows its reason. A server that needs another version of the game says so before the start.
- **The same list inside the game.** A game with the Crustline library can show these servers in the player's language and move to another one without a new start.

## What you get

- **Your brand without a compiler.** Name, logo, theme, links and servers are in [one folder](docs/branding.md).
- **Only your servers, if you want.** Or every server of your game.
- **Three ways to start a game.** San Andreas Multiplayer, a game of your own, or a game in a [compatibility layer](docs/branding.md#the-game) that the player has installed.
- **English and Russian**, and other languages with one file each.

## Build it

You need [Rust](https://rustup.rs), [Node.js](https://nodejs.org) 22 and the [system libraries of Tauri](https://tauri.app/start/prerequisites/).

```sh
git clone https://github.com/crustline-org/crustline-launcher
cd crustline-launcher
npm install
npm run build
```

The installer is in `target/release/bundle`. [`brand/brand.json`](docs/branding.md) names the network and the Hubs that it asks first.

| To | Run |
|---|---|
| Open the launcher and see changes at once | `npm run dev` |
| Work on the interface in a browser, with invented servers | `npm run dev:page` |
| Check the interface | `npm run check` and `npm test` |
| Check the engine | `cargo test` |
| See which servers the Hubs in `brand.json` list | `cargo run -p crustline-launcher-engine --example servers` |

## How it is built

```mermaid
flowchart LR
    brand["brand/<br/>name, look, servers"] --> engine
    page["src/<br/>the window, TypeScript"] <--> app["src-tauri/<br/>Tauri"]
    app <--> engine["crates/engine<br/>Rust"]
    engine --- client["crustline-client<br/>from crustline-core"]
    client <--> hubs["Hubs"]
    client <--> node["Node of the server"]
    engine --> game["The game"]
```

- **The engine does the work**, and the window only shows it. The rules of the network come from the same library as the terminal program, so there is only one place to check them.
- **The key stays in the engine.** On Windows it is encrypted for the account of the player. The game gets a token or a proof for one server, never the key. The window sees the recovery phrase only while it is shown.
- **The window loads nothing from the internet.** It can call fifteen commands of the engine, and move and close itself. Pictures of servers are drawn from their ids.
- **What servers say about themselves is text**, never HTML, and characters that could disturb the list are removed.

## What is missing

- **Signed files and updates.** For now, install a new version over the old one.
- **A start of a real game** through this launcher.
- **Encryption of the key on Linux.** There, only the permissions of the file protect it.
- **The device check.** The launcher cannot prove the chip of the computer yet, so servers that ask for it do not let players in.
- **Pictures and descriptions of servers.** The network does not carry them yet.
- **A start through a real compatibility layer.** The checks use a small program in its place.
- **The module that connects the game in this repository to servers.** It is not part of the launcher yet, so the game starts but does not join the server.

## License

[Apache-2.0](LICENSE), like the Crustline node. The license does not cover the name and the logo of Crustline.
