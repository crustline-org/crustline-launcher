import { expect, test } from "vitest";
import { browse, choices, NO_WISHES } from "./browse";
import type { Server } from "./engine";

function server(id: string, rest: Partial<Server> = {}): Server {
  return {
    id,
    name: id,
    players: 1,
    max_players: 2,
    hubs: 1,
    is_saved: false,
    languages: [],
    mode: null,
    is_favourite: false,
    played: null,
    ban: null,
    fit: "unknown",
    reasons: [],
    ...rest,
  };
}

const servers = [
  server("b", { languages: ["en", "de"], mode: "Roleplay", played: 1, fit: "yes" }),
  server("a", { languages: ["de"], mode: "roleplay ", is_favourite: true, played: 2 }),
  server("c", { mode: "Racing", ban: { text: "", at: 0 } }),
];
const pings = new Map([
  ["a", null],
  ["c", 20],
]);
const names = (wishes: object) =>
  browse(servers, { ...NO_WISHES, ...wishes }, pings)
    .map(({ id }) => id)
    .join("");

test("servers are found by what the player asks for", () => {
  expect(names({})).toBe("bac");
  expect(names({ search: " A" })).toBe("a");
  expect(names({ onlyFitting: true })).toBe("b");
  expect(names({ language: "de", mode: "Roleplay" })).toBe("ba");
});

test("each view has its servers", () => {
  expect(names({ view: "favourites" })).toBe("a");
  expect(names({ view: "recent", order: "name" })).toBe("ab");
  expect(names({ view: "bans" })).toBe("c");
});

test("a server without an answer comes last", () => {
  expect(names({ order: "ping" })).toBe("cba");
  expect(names({ order: "name" })).toBe("abc");
});

test("the same mode in another spelling is offered once", () => {
  expect(choices(servers)).toEqual({ languages: ["de", "en"], modes: ["Racing", "Roleplay"] });
});
