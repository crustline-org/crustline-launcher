import "@fontsource-variable/inter";
import { playDialog, problemView, showPhrase, showSettings, welcome } from "./dialogs";
import { el } from "./dom";
import type { Engine, Look, Player, Server, ServerList } from "./engine";
import { connect, toProblem } from "./engine";
import { chooseLanguage, t } from "./texts";

const REFRESH_MS = 60_000;

const app = document.querySelector<HTMLElement>("#app")!;

function applyBrand(look: Look) {
  document.title = look.name;
  const { style } = document.documentElement;
  for (const [name, color] of Object.entries(look.colors)) style.setProperty(`--${name}`, color);
  if (look.background) style.setProperty("--picture", `url("${look.background}")`);
}

/** The window with the list of servers. */
class Launcher {
  private list: ServerList | null = null;
  private search = "";
  private isLoading = false;
  private language = "en";
  private readonly rows = el("div", { class: "servers" });
  private readonly notice = el("div", { class: "notice" });

  constructor(
    private readonly engine: Engine,
    private readonly look: Look,
    private player: Player,
  ) {}

  async start() {
    this.draw();
    if (!this.look.is_configured) {
      this.rows.replaceChildren(problemView({ code: "not_configured", detail: "" }));
      return;
    }
    void this.refresh();
    setInterval(() => {
      if (!document.hidden) void this.refresh();
    }, REFRESH_MS);
    if (!this.player.exists) {
      await welcome(this.engine, this.player);
      await this.reloadPlayer();
    }
  }

  private async reloadPlayer() {
    this.player = await this.engine.player();
    this.draw();
  }

  private draw() {
    const { look, player } = this;
    this.language = chooseLanguage(player.settings.language, navigator.languages);
    document.documentElement.lang = this.language;
    const tagline = look.tagline[this.language] ?? look.tagline["en"];
    const search = el("input", {
      type: "search",
      value: this.search,
      placeholder: t("search"),
      "aria-label": t("search"),
      oninput: () => {
        this.search = search.value;
        this.drawList();
      },
    });
    app.replaceChildren(
      el(
        "header",
        {},
        look.logo ? el("img", { class: "logo", src: look.logo, alt: look.name }) : el("strong", { class: "logo" }, look.name),
        el(
          "nav",
          {},
          ...look.links.map((link, index) =>
            el("button", { class: "link", onclick: () => void this.engine.openLink(index) }, link.label),
          ),
          el("button", { class: "player", onclick: () => void this.openSettings() }, player.settings.nickname || t("settings")),
        ),
      ),
      el(
        "main",
        {},
        el(
          "div",
          { class: "intro" },
          el("h1", {}, tagline ?? t("servers")),
          el(
            "div",
            { class: "tools" },
            !look.has_own_servers && search,
            el("button", { onclick: () => void this.refresh() }, t("refresh")),
          ),
        ),
        this.notice,
        this.rows,
      ),
    );
    this.drawNotice();
    this.drawList();
  }

  private drawNotice() {
    const isAtRisk = this.player.exists && !this.player.settings.phrase_saved;
    const show = async () => {
      await showPhrase(this.engine);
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
    const { list, rows } = this;
    if (!this.look.is_configured) return;
    if (!list) {
      rows.replaceChildren(el("p", { class: "empty", role: "status" }, t("loading")));
      return;
    }
    const words = this.search.toLocaleLowerCase().trim();
    const found = list.servers.filter((server) => server.name.toLocaleLowerCase().includes(words));
    if (found.length === 0) {
      const text = list.servers.length > 0 ? t("none_found") : t("none");
      rows.replaceChildren(...(list.problem ? [] : [el("p", { class: "empty" }, text)]));
      return;
    }
    rows.replaceChildren(...found.map((server) => this.row(server, list.asked)));
  }

  private row(server: Server, asked: number): HTMLElement {
    const isListed = server.players !== null;
    const facts = [
      isListed ? t("hubs", { count: server.hubs, asked }) : t("not_listed"),
      ...(server.is_saved ? [t("saved")] : []),
    ];
    const isUnfit = server.fit === "no";
    const play = el(
      "button",
      {
        class: "primary",
        disabled: isUnfit || !this.player.exists,
        "aria-label": `${t("join")}: ${server.name}`,
        onclick: () => playDialog(this.engine, server, () => void this.refresh()),
      },
      t("join"),
    );
    return el(
      "article",
      { class: "server" },
      el(
        "div",
        { class: "about" },
        el("h2", {}, server.name),
        el("p", {}, facts.join(" · ")),
        isUnfit && el("p", { class: "unfit" }, `${t("does_not_fit")}: ${server.reasons.join("; ")}`),
      ),
      // A server that does not tell its size has said nothing about players.
      isListed &&
        server.max_players !== 0 &&
        el(
          "p",
          { class: "count" },
          el("strong", {}, t("online", { players: server.players!, max: server.max_players! })),
          ` ${t("players")}`,
        ),
      play,
    );
  }

  private async refresh() {
    if (this.isLoading) return;
    this.isLoading = true;
    app.classList.add("loading");
    try {
      this.list = await this.engine.servers();
    } catch (error) {
      this.list = { servers: this.list?.servers ?? [], asked: 0, problem: toProblem(error) };
    }
    this.isLoading = false;
    app.classList.remove("loading");
    this.drawNotice();
    this.drawList();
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
  app.replaceChildren(el("main", {}, problemView(toProblem(error))));
}
