// An engine with invented servers, to work on the interface in a browser:
// `npm run dev:page`, then http://localhost:1420/?player
//
//   ?player        somebody has played before
//   ?layers        the game needs a compatibility layer
//   ?state=empty   no server is online
//   ?state=offline no Hub answers
//   ?play=CODE     starting a game fails with this problem
import type { Engine, Player, Problem, Server, ServerList } from "./engine";

const PHRASE = Array.from({ length: 24 }, (_, index) => `example${index + 1}`).join(" ");
const DELAY = 350;

function server(index: number, name: string, players: number | null, rest: Partial<Server> = {}): Server {
  return {
    id: index.toString(16).padStart(64, "0"),
    name,
    players,
    max_players: players === null ? null : 200,
    hubs: players === null ? 0 : 3,
    is_saved: false,
    fit: "unknown",
    reasons: [],
    ...rest,
  };
}

const SERVERS = [
  server(1, "Driftline Roleplay", 137, { is_saved: true, fit: "yes" }),
  server(2, "Northside Freeroam", 84, { fit: "yes", hubs: 2 }),
  server(3, "Sunset Racing League", 41),
  server(4, "Old School Deathmatch", 12, {
    fit: "no",
    reasons: ['the server speaks "example" 3 to 4, not "example" 2'],
  }),
  server(5, "Quiet Valley", 0, { fit: "yes" }),
  server(6, "Harbour Nights", null, { is_saved: true }),
];

export function demo(options: URLSearchParams): Engine {
  const state = options.get("state");
  const player: Player = {
    exists: options.has("player"),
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
        colors: brand.colors,
        links: brand.links,
        is_configured: state !== "unconfigured",
        has_own_servers: false,
        asks_for_game: true,
        uses_layers: options.has("layers"),
      };
    },
    player: () => after(player, 0),
    createPlayer: async () => {
      await after(null);
      player.exists = true;
    },
    restorePlayer: async (phrase) => {
      await after(null);
      if (phrase.trim().split(/\s+/).length !== 24) throw { code: "wrong_phrase", detail: "" } satisfies Problem;
      player.exists = true;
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
    layers: async () => {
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
      return layers.map((layer) => ({ ...layer, is_chosen: layer.program === chosen }));
    },
    chooseProgram: async () => "D:\\Tools\\mine.exe",
    chooseDirectory: async () => "C:\\Games\\GTA San Andreas",
    openLink: async (index) => console.log(`link ${index}`),
  };
}
