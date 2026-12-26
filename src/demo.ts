// An engine with invented servers, to work on the interface in a browser:
// `npm run dev:page`, then http://localhost:1420/?player
//
//   ?player        somebody has played before
//   ?service       the Crustline service holds the player, as on Windows
//   ?service=move  the launcher holds a player that has to move there
//   ?nochip        the computer has no TPM 2.0 chip
//   ?theme=blue    another theme, or light
//   ?nogame        no game is installed
//   ?layers        the game needs a compatibility layer, or `none` is found
//   ?nomodule      the module for the servers is missing
//   ?state=empty   no server is online
//   ?state=offline no Hub answers
//   ?play=CODE     starting a game fails with this problem
import type { Engine, Installed, Look, Player, Problem, Server, ServerList } from "./engine";

const PHRASE = Array.from({ length: 24 }, (_, index) => `example${index + 1}`).join(" ");
const DELAY = 350;

function server(index: number, name: string, players: number | null, rest: Partial<Server> = {}): Server {
  return {
    id: `${index.toString(16).padStart(4, "0")}${(index * 7919).toString(16).padStart(4, "0")}`.padEnd(64, "0"),
    name,
    players,
    max_players: players === null ? null : 300,
    hubs: players === null ? 0 : 3,
    is_saved: false,
    languages: ["en"],
    mode: null,
    is_favourite: false,
    played: null,
    ban: null,
    fit: "unknown",
    reasons: [],
    ...rest,
  };
}

const DAY = 86_400_000;
const SERVERS = [
  server(7, "Pinewood Roleplay", 212, { mode: "Roleplay", is_saved: true, fit: "yes", is_favourite: true, played: Date.now() - DAY }),
  server(8, "Harbor City Freeroam", 187, { mode: "Freeroam", fit: "yes", hubs: 2 }),
  server(13, "Northgate Drift", 164, { mode: "Racing", languages: ["de", "en"], fit: "yes" }),
  server(9, "Redrock Survival", 130, {
    mode: "Survival",
    is_saved: true,
    fit: "yes",
    played: Date.now() - 9 * DAY,
    ban: { text: "you are banned from this server for another 19 days: Speed hack", at: Date.now() - 2 * DAY },
  }),
  server(10, "Violet Bay Stunts", 88, {
    mode: "Stunts",
    languages: ["pl"],
    fit: "no",
    reasons: ['the server speaks "example" 3 to 4, not "example" 2'],
  }),
  server(11, "Greenfield Life", 61, { mode: "Roleplay", languages: ["es"], fit: "yes" }),
  server(12, "Sunset Deathmatch", 42, { mode: "Deathmatch", languages: ["ru"] }),
  server(14, "Quiet Valley", null, { is_saved: true, mode: "Roleplay", languages: ["fr"], played: Date.now() - 30 * DAY }),
];

export function demo(options: URLSearchParams): Engine {
  const state = options.get("state");
  const player: Player = {
    state: options.get("service") === "move" ? "unmoved" : options.has("player") ? "ready" : "missing",
    in_service: options.has("service"),
    has_chip: !options.has("nochip"),
    settings: {
      nickname: options.has("player") ? "Alex_Rivers" : "",
      language: options.get("language"),
      game_directory: null,
      layer: null,
      added_layers: [],
      phrase_saved: options.has("player"),
    },
  };
  const after = async <T>(value: T, delay = DELAY): Promise<T> => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    return structuredClone(value);
  };
  return {
    look: async () => {
      const [{ default: brand }, { default: logo }] = await Promise.all([
        import("../brand/brand.json"),
        import("../brand/logo.png"),
      ]);
      return {
        name: brand.name,
        tagline: brand.tagline,
        logo,
        background: null,
        theme: (options.get("theme") ?? "dark") as Look["theme"],
        colors: brand.colors,
        links: brand.links,
        is_configured: state !== "unconfigured",
        has_own_servers: false,
        asks_for_game: true,
        uses_layers: options.has("layers"),
        client: options.has("layers") ? "example_client" : null,
        starts_alone: options.has("layers"),
      };
    },
    player: () => after(player, 0),
    openWords: async () => {
      await after(null, 2500);
      player.state = "ready";
    },
    createPlayer: async () => {
      await after(null);
      player.state = "ready";
    },
    restorePlayer: async (phrase) => {
      await after(null);
      if (phrase.trim().split(/\s+/).length !== 24) throw { code: "wrong_phrase", detail: "" } satisfies Problem;
      player.state = "ready";
      player.settings.phrase_saved = true;
    },
    phrase: () => after(PHRASE),
    changeSettings: async (settings) => {
      if (!/^[!-~]{3,24}$/.test(settings.nickname)) throw { code: "wrong_nickname", detail: "" } satisfies Problem;
      player.settings = structuredClone(settings);
    },
    servers: () => {
      const list: ServerList = { servers: SERVERS, asked: 3, problem: null };
      if (state === "empty") list.servers = [];
      if (state === "offline") {
        list.servers = SERVERS.filter((server) => server.is_saved).map((server) => ({
          ...server,
          players: null,
          max_players: null,
          hubs: 0,
        }));
        list.asked = 0;
        list.problem = { code: "no_hub", detail: "no Hub is known or answers" };
      }
      return after(list);
    },
    setFavourite: async (id, isFavourite) => {
      const server = SERVERS.find((server) => server.id === id);
      if (server) server.is_favourite = isFavourite;
    },
    ping: async (id) => {
      const place = SERVERS.findIndex((server) => server.id === id);
      return after(SERVERS[place]?.players === null ? null : 38 + ((place * 17) % 60), 80 * place);
    },
    play: async (_, acceptUnknown, onStage) => {
      onStage("signing_in");
      await after(null, 900);
      const code = options.get("play");
      if (code && !(code === "unknown_fit" && acceptUnknown)) {
        throw { code, detail: "you are banned from this server for another 7 days: Speed hack" } satisfies Problem;
      }
      onStage("starting");
      await after(null, 900);
      onStage("running");
      await after(null, 2000);
    },
    installed: async (search) => {
      const games = [
        { directory: "D:\\Game", name: "Example Game" },
        { directory: "E:\\Backup\\Game", name: "Example Game" },
      ];
      const folder = player.settings.game_directory;
      if (folder && !games.some(({ directory }) => directory === folder)) games.push({ directory: folder, name: "" });
      const hasClient = options.has("layers") && !options.has("nomodule");
      const found = [
        { program: "C:\\Programs\\Example\\example.exe", name: "Example Layer", note: "NVIDIA", is_ready: true },
        { program: "D:\\Other-1.2\\other.exe", name: "Other Layer", note: "", is_ready: true },
      ];
      const added = player.settings.added_layers.map((program) => ({
        program,
        name: program.split("\\").at(-1)!.replace(/\.exe$/, ""),
        note: "",
        is_ready: false,
      }));
      const layers = options.get("layers") === "none" ? added : [...found, ...added];
      const chosen = player.settings.layer ?? layers[0]?.program;
      const hasGame = !options.has("nogame");
      const installed: Installed = {
        games: hasGame ? games.map((game, index) => ({ ...game, is_chosen: folder ? game.directory === folder : index === 0 })) : [],
        layers: options.has("layers") ? layers.map((layer) => ({ ...layer, is_chosen: layer.program === chosen })) : [],
        client: hasClient ? "D:\\Example\\example_client.dll" : null,
        is_complete: hasGame && (!options.has("layers") || (hasClient && layers.length > 0)),
      };
      return after(installed, search ? 1200 : DELAY);
    },
    gameIn: async (directory) => ({ directory, name: "", is_chosen: true }),
    chooseProgram: async () => "D:\\Tools\\mine.exe",
    chooseDirectory: async () => "C:\\Games\\Mine",
    openLink: async (index) => console.log(`link ${index}`),
  };
}
