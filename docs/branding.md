# Make it your launcher

Everything that belongs to a server owner is in the folder [`brand`](../brand). The launcher reads it at every start, so you can try changes without building anything.

## In five steps

1. **Name it.** Set `name`, and set `id` to something that is only yours, such as `com.example.launcher`.
2. **Choose the network.** Keep `network` and `hubs` to be part of ours, or set your own with at least one address in `hubs`. The launcher finds more Hubs by itself.
3. **List your servers.** Put their ServerIDs into `servers`. `crustd id` prints the one of a node. With an empty list, the launcher shows every server of the game.
4. **Give it your look.** Replace `logo.png` and `icon.svg`, and choose a `theme` and an accent colour.
5. **Build the installer** with `npm run build`, as the [README](../README.md#build-it) describes.

> [!WARNING]
> **Never change `id` after your first release.** It names the folder with the key of the player. With another `id`, every player starts as a stranger and has to enter the recovery phrase.

## The file `brand.json`

Editors that know JSON Schema check the file while you type. If something is wrong, the launcher says which field it is.

| Field | Meaning |
|---|---|
| `name` | Name of the launcher and its window |
| `id` | 3 to 64 letters, digits, dots or dashes |
| `tagline` | Line under the heading, by language: `{"en": "…"}` |
| `logo`, `background` | SVG, PNG, JPEG or WebP files in this folder, up to 8 MB |
| `theme`, `colors` | See [below](#colours) |
| `links` | Entries at the bottom of the menu: `{"label": "Forum", "url": "https://…"}` |
| `network` | 16 hexadecimal digits |
| `hubs` | `https://192.0.2.1:8443#<HubID>`. With the HubID, nobody else can answer in its place |
| `servers` | ServerIDs in the order in which players see them |
| `game` | See [below](#the-game) |
| `allow_networks` | For tests in a local network, such as `["192.168.1.0/24"]` |

## Colours

Set `theme` to `dark`, `blue` or `light`. Then change single colours, for example only `accent` and `on-accent`:

```json
"theme": "dark",
"colors": { "accent": "#f0b35a", "on-accent": "#241503" }
```

| Name | Used for |
|---|---|
| `background` | The window behind the servers |
| `panel`, `surface` | The menu, and the selected server, fields and buttons |
| `line`, `line-strong` | Borders |
| `text`, `muted` | Important and less important text |
| `accent`, `on-accent` | The main button and the text on it |
| `highlight` | The selected entry of the menu |
| `good`, `warning`, `bad` | Checks, warnings and bans. `good-back` and so on are the areas behind them |

## The game

**San Andreas Multiplayer.** The launcher starts the open.mp launcher or SA-MP, whichever the player has. Your server needs the [Crustline component for open.mp](https://github.com/crustline-org/crustline-core/blob/main/adapters/open-mp/README.md).

```json
"game": { "id": "mp.open", "start": { "kind": "san-andreas" } }
```

**Your own game.** It has to contain the [Crustline library](https://github.com/crustline-org/crustline-core/blob/main/docs/sdk.md).

```json
"game": {
  "id": "org.example.game",
  "start": {
    "kind": "program",
    "program": "my-game.exe",
    "arguments": ["--windowed"],
    "directory": "game",
    "setup": "setup.json"
  }
}
```

| Field | Meaning |
|---|---|
| `directory` | Folder of the game, beside the launcher. Without it, the launcher looks for the game on the disks of the player |
| `setup` | File in the folder `brand` that [says which servers fit](https://github.com/crustline-org/crustline-core/blob/main/docs/sdk.md#say-which-games-fit). With it, players do not end up on servers where they cannot play |

**A game in a compatibility layer.** Some games run only with a program that stands between them and the computer. The player installs that program and the game. The launcher finds the layer, passes it the game and loads your library.

```json
"game": {
  "id": "org.example.game",
  "start": {
    "kind": "layer",
    "program": "title.exe",
    "module": "module/my-library.dll",
    "layers": [
      {
        "name": "Example Layer",
        "program": "Example/bin/example.exe",
        "arguments": ["run", "{game}"],
        "environment": { "EXAMPLE_DATA": "{home}/data" }
      }
    ]
  }
}
```

| Field | Meaning |
|---|---|
| `program` | The file by which the launcher finds the game on the disks of the player. Without it, the launcher takes any game for an Xbox console, because each has a `MicrosoftGame.Config` with its name and its program |
| `module` | Your library, beside the launcher. Without it, the game has to contain the library already |
| `starter` | Your own program, [instead of a library](#a-starter) |
| `environment` | Variables that your library or your starter reads |
| `arguments` | For a layer that the player adds and you do not list. `["run", "{game}"]` if you leave it out |
| `layers` | What to look for, the best one first. Players can choose another one or add their own in the settings |

For each layer:

| Field | Meaning |
|---|---|
| `program` | Where it is in the usual folders for programs |
| `unpacked` | `true` if it has no installer. `Example` then also finds a folder `Example-1.2` in the downloads and beside the game |
| `with` | A second file that must be there, if different layers use the same names |
| `note` | A few words beside the name, such as the graphics cards it is for |
| `folders` | Variables with folders of the layer, such as `{ "EXAMPLE_DLSS": "dlss" }`. They are set only if the folder is there |
| `choices` | What the player has chosen in the layer's own launcher, so that the game looks the same from here. `file` is a JSON file in `%APPDATA%`. Each of the `values` has a `field`, such as `launch.resolution`, an `argument` or a `variable` for the layer, and what is `usual` without a choice. `{screen}` is the size of the screen, at most 1920x1200. Put `{choices}` where the arguments belong |
| `modules_variable` | The variable with the folder of modules, if the layer loads them itself. Otherwise the launcher loads your library before the layer runs, which works only on Windows |

`{game}` is the path of the game, and `{home}` the folder of the layer. The launcher downloads neither games nor layers.

### A starter

A starter is a program of yours that starts the layer, shows the servers inside the game and signs the player in by itself. The launcher then also offers to open the game without a server.

```json
"starter": {
  "program": "starter/my-starter.exe",
  "arguments": ["--extra", "1"],
  "client": { "file": "client/my-client.dll", "argument": "--client" }
}
```

`client` is the module that connects the game with a server. The launcher takes the one in its own folder, or else the newest one on the disks of the player.

The starter gets these arguments, then your own, then `--report --` and the command of the layer:

| Argument | Meaning |
|---|---|
| `--network`, `--hubs` | As in `brand.json`. Hubs have commas between them |
| `--game`, `--title` | The `id` of the game, and the path of its program |
| `--nickname` | What the player wants to be called |
| Your `argument` | The path of the client module |
| `--mods-variable` | The `modules_variable` of the layer, if it has one. It is given only together with `client` |
| `--join` | ServerID, if the player has chosen a server in the launcher |

It writes one line to its standard output for each step: `finding`, `signing-in`, `starting` and `running`. If something is wrong, it writes `problem`, one of `no-chip`, `no-player`, `not-found`, `refused`, `not-ready` (the owner has not finished setting up the server), `incomplete` (something for joining is missing) and `unreachable`, and a text for the player, and ends with a code other than 0. The starter runs until the player leaves the game.

## Change more than the brand

The window and the work behind it are separate, so you can replace one and keep the other.

| You want to | Change |
|---|---|
| Move or restyle things | [`src/styles.css`](../src/styles.css) |
| Add a language | A file in [`src/locales`](../src/locales), named in [`src/texts.ts`](../src/texts.ts) |
| Build another interface | Everything in [`src`](../src). [`src/engine.ts`](../src/engine.ts) lists what you can ask the engine |
| Use another framework | Write your own window around the Rust library in [`crates/engine`](../crates/engine) |

`npm run dev:page` opens the interface in a browser with invented servers. [`src/demo.ts`](../src/demo.ts) says how to see the rarer states.

The license lets you change and distribute the launcher, also without publishing your changes. It gives no right to the name and the logo of Crustline, so use your own.
