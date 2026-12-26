// Which servers are shown, and in which order. No interface here, so that it
// can be tested.
import type { Server } from "./engine";

export type View = "servers" | "favourites" | "recent" | "bans";
export type Order = "players" | "ping" | "name";

export interface Wishes {
  view: View;
  search: string;
  onlyFitting: boolean;
  language: string;
  mode: string;
  order: Order;
}

export const NO_WISHES: Wishes = {
  view: "servers",
  search: "",
  onlyFitting: false,
  language: "",
  mode: "",
  order: "players",
};

const BELONGS: Record<View, (server: Server) => boolean> = {
  servers: () => true,
  favourites: (server) => server.is_favourite,
  recent: (server) => server.played !== null,
  bans: (server) => server.ban !== null,
};

export const inView = (servers: Server[], view: View) => servers.filter(BELONGS[view]);

/** Modes are written by people, so "Roleplay" and "roleplay " are one. */
const plain = (text: string | null) => (text ?? "").trim().toLocaleLowerCase();

export function browse(servers: Server[], wishes: Wishes, pings: ReadonlyMap<string, number | null>): Server[] {
  const words = plain(wishes.search);
  const found = inView(servers, wishes.view).filter(
    (server) =>
      plain(server.name).includes(words) &&
      (!wishes.onlyFitting || server.fit === "yes") &&
      (!wishes.language || server.languages.includes(wishes.language)) &&
      (!wishes.mode || plain(server.mode) === plain(wishes.mode)),
  );
  if (wishes.view === "recent") return found.sort((a, b) => b.played! - a.played!);
  // The engine has sorted by players, or as the owner wants it.
  if (wishes.order === "name") return found.sort((a, b) => a.name.localeCompare(b.name));
  if (wishes.order === "ping") {
    const ping = (server: Server) => pings.get(server.id) ?? Number.MAX_SAFE_INTEGER;
    return found.sort((a, b) => ping(a) - ping(b));
  }
  return found;
}

/** What the filters offer. The spelling that comes first stands for the others. */
export function choices(servers: Server[]): { languages: string[]; modes: string[] } {
  const modes = new Map<string, string>();
  for (const { mode } of servers) {
    if (mode !== null && plain(mode) !== "" && !modes.has(plain(mode))) modes.set(plain(mode), mode);
  }
  return {
    languages: [...new Set(servers.flatMap((server) => server.languages))].sort(),
    modes: [...modes.values()].sort((a, b) => a.localeCompare(b)),
  };
}
