import "@fontsource-variable/figtree";
// Figtree has no Cyrillic letters.
import "@fontsource-variable/inter";
import { art } from "./art";
import { browse, choices, inView, NO_WISHES, type Order, type View } from "./browse";
import { playDialog, problemView, showPhrase, showSettings, welcome } from "./dialogs";
import { el } from "./dom";
import type { Engine, Installed, Look, Player, Server, ServerList } from "./engine";
import { connect, toProblem, windowControls } from "./engine";
import { flag, languageName } from "./flags";
import { icon, type Icon } from "./icons";
import { chooseLanguage, t } from "./texts";

const REFRESH_MS = 60_000;
/** Whoever has thousands of servers in the list does not contact them all. */
const MAX_PINGS = 60;
const PINGS_AT_ONCE = 8;
const VIEWS: [View, Icon][] = [
  ["servers", "servers"],
  ["favourites", "star"],
  ["recent", "clock"],
  ["bans", "ban"],
];
const ORDERS: Order[] = ["players", "ping", "name"];

const app = document.querySelector<HTMLElement>("#app")!;

function applyBrand(look: Look) {
  document.title = look.name;
  const { style, dataset } = document.documentElement;
  dataset.theme = look.theme;
  for (const [name, color] of Object.entries(look.colors)) style.setProperty(`--${name}`, color);
  if (look.background) style.setProperty("--picture", `url("${look.background}")`);
}

function titleBar(name: string): HTMLElement {
  const control = (action: keyof typeof windowControls, name: Icon) =>
    el("button", { "aria-label": t(`window.${action}`), onclick: () => void windowControls[action]() }, icon(name));
  return el(
    "div",
    { class: "title-bar", "data-tauri-drag-region": true },
    el("span", { "data-tauri-drag-region": true }, name),
    control("minimize", "minimize"),
    control("maximize", "maximize"),
    control("close", "cross"),
  );
}

type Mark = "good" | "bad" | "open";
const MARKS: Record<Mark, Icon> = { good: "check", bad: "cross", open: "question" };

function check(mark: Mark, title: string, text: string): HTMLElement {
  return el(
    "li",
    { class: "check-line" },
    el("span", { class: `mark ${mark}` }, icon(MARKS[mark])),
    el("div", {}, el("strong", {}, title), text !== "" && el("p", {}, text)),
  );
}

/** The window: menu, list of servers and the server that is selected. */
class Launcher {
  private list: ServerList | null = null;
  private wishes = { ...NO_WISHES };
  private selected: string | null = null;
  private installed: Installed = { games: [], layers: [], client: null, is_complete: false };
  private isSearching = true;
  private isLoading = false;
  private readonly pings = new Map<string, number | null>();
  private readonly rowsById = new Map<string, { row: HTMLElement; ping: HTMLElement }>();
  private readonly menu = el("nav");
  private readonly head = el("div", { class: "head" });
  private readonly notice = el("div", { class: "notice" });
  private readonly rows = el("div", { class: "servers" });
  private readonly card = el("aside");

  constructor(
    private readonly engine: Engine,
    private readonly look: Look,
    private player: Player,
  ) {}

  async start() {
    this.setLanguage();
    app.replaceChildren(
      titleBar(this.look.name),
      el("div", { class: "body" }, this.menu, el("main", {}, this.head, this.notice, this.rows), this.card),
    );
    this.draw();
    if (!this.look.is_configured) {
      this.rows.replaceChildren(problemView({ code: "not_configured", detail: "" }));
      return;
    }
    void this.refresh();
    void this.findInstalled();
    setInterval(() => {
      if (!document.hidden) void this.refresh();
    }, REFRESH_MS);
    await this.welcome();
  }

  private async welcome() {
    const { state, in_service, settings } = this.player;
    // The service can have a player of another launcher, and this one no name.
    const isNamed = settings.nickname !== "" || !in_service;
    if (state === "ready" && isNamed) return;
    await welcome(this.engine, this.player);
    await this.reloadPlayer();
  }

  private setLanguage() {
    document.documentElement.lang = chooseLanguage(this.player.settings.language, navigator.languages);
  }

  private async reloadPlayer() {
    this.player = await this.engine.player();
    this.setLanguage();
    this.draw();
    if (this.player.state !== "ready") return this.welcome();
    await this.findInstalled();
  }

  /** Shows what is known, and looks through the disks only if something is missing. */
  private async findInstalled() {
    const look = async (search: boolean) => {
      this.installed = await this.engine.installed(search).catch(() => this.installed);
      this.isSearching = !search && !this.installed.is_complete;
      this.drawCard();
    };
    await look(false);
    if (this.isSearching) await look(true);
  }

  private draw() {
    this.drawMenu();
    this.drawHead();
    this.drawNotice();
    this.drawList();
  }

  private get servers(): Server[] {
    return this.list?.servers ?? [];
  }

  private drawMenu() {
    const { look, player } = this;
    const { nickname, phrase_saved } = player.settings;
    const item = (name: Icon, text: string, onclick: () => void, rest: object = {}, count = 0) =>
      el(
        "button",
        { class: "item", onclick, title: text, ...rest },
        icon(name),
        el("span", {}, text),
        count > 0 && el("span", { class: "number" }, count.toLocaleString(document.documentElement.lang)),
      );
    const views = VIEWS.map(([view, name]) => {
      const count = view === "recent" ? 0 : inView(this.servers, view).length;
      const show = () => this.showView(view);
      return item(name, t(`view.${view}`), show, { "aria-current": this.wishes.view === view && "page" }, count);
    });
    this.menu.replaceChildren(
      look.logo ? el("img", { class: "logo", src: look.logo, alt: look.name }) : el("strong", { class: "logo" }, look.name),
      ...views,
      item("gear", t("settings"), () => void this.openSettings()),
      el("div", { class: "space" }),
      ...look.links.map((link, index) => item("link", link.label, () => void this.engine.openLink(index))),
      ...(player.state === "ready"
        ? [
            el(
              "button",
              { class: "player", onclick: () => void this.openSettings() },
              el("span", { class: "avatar" }, (nickname[0] ?? "?").toLocaleUpperCase()),
              el("span", {}, el("strong", {}, nickname), el("small", {}, t(phrase_saved ? "key.safe" : "key.at_risk"))),
            ),
          ]
        : []),
    );
  }

  private showView(view: View) {
    this.wishes.view = view;
    this.draw();
  }

  private drawHead() {
    const { look, wishes } = this;
    const { lang } = document.documentElement;
    const refresh = el(
      "button",
      { class: "quiet icon-only", title: t("refresh"), "aria-label": t("refresh"), onclick: () => void this.refresh() },
      icon("refresh"),
    );
    const alone = el(
      "button",
      { class: "alone", title: t("open_game.text"), onclick: () => this.playAlone() },
      icon("play"),
      t("open_game"),
    );
    const search = el("input", {
      type: "search",
      value: wishes.search,
      placeholder: t("search"),
      "aria-label": t("search"),
      oninput: () => {
        wishes.search = search.value;
        this.drawList();
      },
    });
    const fitting = el("input", {
      type: "checkbox",
      checked: wishes.onlyFitting,
      onchange: () => {
        wishes.onlyFitting = fitting.checked;
        this.drawList();
      },
    });
    const order = el(
      "select",
      { "aria-label": t("order"), onchange: () => this.changeOrder(order.value as Order) },
      ...ORDERS.map((name) => el("option", { value: name, selected: name === wishes.order }, t(`order.${name}`))),
    );
    const tagline = look.tagline[lang] ?? look.tagline["en"];
    this.head.replaceChildren(
      el("div", { class: "heading" }, el("h1", {}, t(`view.${wishes.view}`)), refresh, look.starts_alone && alone),
      ...(wishes.view === "servers" && tagline ? [el("p", { class: "tagline" }, tagline)] : []),
      ...(look.has_own_servers
        ? []
        : [
            el(
              "div",
              { class: "tools" },
              el("label", { class: "search" }, icon("search"), search),
              el("label", { class: "button" }, fitting, t("only_fitting")),
              this.filters(),
              wishes.view !== "recent" && order,
            ),
          ]),
    );
  }

  private changeOrder(order: Order) {
    this.wishes.order = order;
    this.drawList();
  }

  private filters(): HTMLElement {
    const { wishes } = this;
    const { languages, modes } = choices(this.servers);
    const field = (name: "language" | "mode", values: string[], text: (value: string) => string) => {
      const select = el(
        "select",
        {
          onchange: () => {
            wishes[name] = select.value;
            mark();
            this.drawList();
          },
        },
        el("option", { value: "" }, t("filter.any")),
        ...values.map((value) => el("option", { value, selected: value === wishes[name] }, text(value))),
      );
      return el("label", {}, t(`filter.${name}`), select);
    };
    const button = el("summary", { class: "button" }, icon("filter"), t("filters"));
    const mark = () => button.classList.toggle("active", wishes.language !== "" || wishes.mode !== "");
    mark();
    return el(
      "details",
      { class: "filters" },
      button,
      el("div", { class: "panel" }, field("language", languages, languageName), field("mode", modes, (mode) => mode)),
    );
  }

  private drawNotice() {
    const isAtRisk = this.player.state === "ready" && !this.player.settings.phrase_saved;
    const show = async () => {
      await showPhrase(this.engine, this.player);
      await this.reloadPlayer();
    };
    const problem = this.list?.problem;
    const reminder = el(
      "div",
      { class: "reminder" },
      el("p", {}, t("phrase.reminder")),
      el("button", { onclick: () => void show() }, t("phrase.show")),
    );
    this.notice.replaceChildren(...(problem ? [problemView(problem)] : []), ...(isAtRisk ? [reminder] : []));
  }

  private drawList() {
    if (!this.look.is_configured) return;
    this.rowsById.clear();
    const { list, wishes } = this;
    if (!list) {
      this.rows.replaceChildren(el("p", { class: "empty", role: "status" }, t("loading")));
      this.card.replaceChildren();
      return;
    }
    const found = browse(list.servers, wishes, this.pings);
    if (!found.some(({ id }) => id === this.selected)) this.selected = found[0]?.id ?? null;
    if (found.length > 0) {
      this.rows.replaceChildren(...found.map((server) => this.row(server)));
    } else {
      const all = inView(list.servers, wishes.view).length;
      const text = all > 0 ? t("none_found") : t(`none.${wishes.view}`);
      // The problem above the list already says why it is empty.
      const isExplained = list.problem !== null && wishes.view === "servers";
      this.rows.replaceChildren(...(isExplained ? [] : [el("p", { class: "empty" }, text)]));
    }
    this.drawCard();
  }

  private row(server: Server): HTMLElement {
    const ping = el("span", { class: "ping" }, this.pingText(server.id));
    const row = el(
      "button",
      {
        class: server.ban ? "server banned" : "server",
        "aria-pressed": String(server.id === this.selected),
        onclick: () => this.select(server.id),
        ondblclick: () => this.play(server),
      },
      art(server.id, 56, 56),
      el(
        "span",
        { class: "about" },
        el("span", { class: "name" }, server.name),
        el(
          "span",
          { class: "facts" },
          ...server.languages.map(flag),
          server.mode,
          server.ban && el("span", { class: "tag bad" }, t("tag.banned")),
          server.fit === "no" && el("span", { class: "tag warning" }, t("tag.does_not_fit")),
          server.players === null && el("span", { class: "tag" }, t("not_listed")),
        ),
      ),
      this.count(server),
      ping,
    );
    this.rowsById.set(server.id, { row, ping });
    return row;
  }

  private count({ players, max_players }: Server): HTMLElement {
    // A server that does not tell its size has said nothing about players.
    if (players === null || !max_players) return el("span", { class: "count" }, "–");
    const label = `${t("players")}: ${players} / ${max_players}`;
    return el("span", { class: "count", role: "img", "aria-label": label }, el("strong", {}, String(players)), ` / ${max_players}`);
  }

  private pingText(id: string): string {
    const ping = this.pings.get(id);
    return ping === undefined || ping === null ? "–" : t("ms", { ms: ping });
  }

  private select(id: string) {
    this.selected = id;
    for (const [other, { row }] of this.rowsById) row.setAttribute("aria-pressed", String(other === id));
    this.drawCard();
  }

  private drawCard() {
    const server = this.servers.find(({ id }) => id === this.selected);
    if (!server) {
      this.card.replaceChildren();
      return;
    }
    const { asked } = this.list!;
    const isListed = server.players !== null;
    const [main] = server.languages;
    const favourite = t(server.is_favourite ? "favourite.remove" : "favourite.add");
    const fact = (value: string | HTMLElement, name: string) =>
      el("div", {}, value instanceof HTMLElement ? value : el("strong", {}, value), el("span", {}, name));
    this.card.replaceChildren(
      art(server.id, 392, 168),
      el(
        "div",
        { class: "details" },
        el(
          "div",
          {},
          el("h2", {}, server.name),
          el(
            "p",
            { class: "source" },
            [server.mode, isListed ? t("hubs", { count: server.hubs, asked }) : t("not_listed")].filter(Boolean).join(" · "),
          ),
        ),
        el(
          "div",
          { class: "stats" },
          fact(this.count(server), t("players")),
          fact(this.pingText(server.id), t("ping")),
          fact(main ? el("strong", { class: "language" }, flag(main), languageName(main)) : "–", t("filter.language")),
        ),
        el("h3", {}, t("before")),
        el("ul", { class: "checks" }, ...this.checks(server)),
        el(
          "div",
          { class: "play" },
          el(
            "button",
            { class: "primary", disabled: !this.canPlay(server), onclick: () => this.play(server) },
            icon("play"),
            t("join"),
          ),
          el(
            "button",
            {
              class: "icon-only",
              title: favourite,
              "aria-label": favourite,
              "aria-pressed": String(server.is_favourite),
              onclick: () => void this.toggleFavourite(server),
            },
            icon("star"),
          ),
        ),
      ),
    );
  }

  private checks(server: Server): HTMLElement[] {
    const { lang } = document.documentElement;
    const lines = {
      yes: () => check("good", t("fit.yes"), ""),
      no: () => check("bad", t("fit.no"), server.reasons.join("; ")),
      unknown: () => check("open", t("fit.unknown"), t("fit.unknown_text")),
    };
    const { games, layers, client } = this.installed;
    const game = games.find(({ is_chosen }) => is_chosen);
    const layer = layers.find(({ is_chosen, is_ready }) => is_chosen && is_ready);
    const found = (kind: "game" | "layer" | "client", text: string | undefined) => {
      const name = this.look.client ?? "";
      if (text !== undefined) return check("good", t(`${kind}.found`), text);
      if (this.isSearching) return check("open", t(`${kind}.searching`), "");
      return check("bad", t(`${kind}.missing`), t(`${kind}.missing_text`, { name }));
    };
    const ban = server.ban;
    const chipLine = this.player.has_chip
      ? check("good", t("chip.found"), "")
      : check("bad", t("chip.missing"), t("chip.missing_text"));
    return [
      ...(this.look.asks_for_game ? [found("game", game && `${game.name} · ${game.directory}`)] : []),
      lines[server.fit](),
      ...(this.look.uses_layers ? [found("layer", layer && `${layer.name} · ${layer.program}`)] : []),
      ...(this.look.client !== null ? [found("client", client ?? undefined)] : []),
      ...(this.player.in_service ? [chipLine] : []),
      ban
        ? check("bad", t("ban.yes", { date: new Date(ban.at).toLocaleDateString(lang) }), ban.text)
        : server.played !== null
          ? check("good", t("ban.no"), t("ban.no_text", { date: new Date(server.played).toLocaleDateString(lang) }))
          : check("open", t("ban.unknown"), t("ban.unknown_text")),
    ];
  }

  private canPlay(server: Server): boolean {
    return server.fit !== "no" && this.player.state === "ready" && this.player.has_chip;
  }

  private play(server: Server) {
    if (this.canPlay(server)) playDialog(this.engine, server, () => void this.refresh());
  }

  private playAlone() {
    if (this.player.state !== "ready" || !this.player.has_chip) return;
    playDialog(this.engine, { id: null, name: t("open_game") }, () => void this.refresh());
  }

  private async toggleFavourite(server: Server) {
    const isFavourite = !server.is_favourite;
    await this.engine.setFavourite(server.id, isFavourite);
    server.is_favourite = isFavourite;
    this.drawMenu();
    // In the list of favourites, the row has to go.
    if (this.wishes.view === "favourites") this.drawList();
    else this.drawCard();
  }

  private async refresh() {
    if (this.isLoading) return;
    this.isLoading = true;
    app.classList.add("loading");
    try {
      this.list = await this.engine.servers();
    } catch (error) {
      this.list = { servers: this.servers, asked: 0, problem: toProblem(error) };
    }
    app.classList.remove("loading");
    this.drawMenu();
    // Whoever is typing or choosing there must not be disturbed.
    if (!this.head.contains(document.activeElement)) this.drawHead();
    this.drawNotice();
    this.drawList();
    await this.measure();
    this.isLoading = false;
  }

  /** Asks the servers at the top how far away they are. */
  private async measure() {
    const waiting = browse(this.servers, this.wishes, this.pings)
      .slice(0, MAX_PINGS)
      .map(({ id }) => id);
    const work = async () => {
      for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) {
        const ping = await this.engine.ping(id).catch(() => null);
        this.pings.set(id, ping);
        const shown = this.rowsById.get(id);
        if (shown) shown.ping.textContent = this.pingText(id);
        if (id === this.selected) this.drawCard();
      }
    };
    await Promise.all(Array.from({ length: PINGS_AT_ONCE }, work));
    if (this.wishes.order === "ping") this.drawList();
  }

  private async openSettings() {
    if (!this.look.is_configured) return;
    const isChanged = await showSettings(this.engine, this.look, this.player);
    if (isChanged) await this.reloadPlayer();
  }
}

try {
  const engine = await connect();
  const look = await engine.look();
  applyBrand(look);
  const player = await engine.player();
  await new Launcher(engine, look, player).start();
} catch (error) {
  chooseLanguage(null, navigator.languages);
  app.replaceChildren(titleBar(document.title), el("main", {}, problemView(toProblem(error))));
}
