import { el } from "./dom";
import type { Engine, Layer, Look, Player, Problem } from "./engine";
import { toProblem } from "./engine";
import { chooseLanguage, describe, LANGUAGES, t } from "./texts";

/** Problems whose detail is meant for the player and not only for experts. */
const EXPLAINED = new Set(["refused", "does_not_fit"]);

export function problemView(problem: Problem): HTMLElement {
  const isExplained = EXPLAINED.has(problem.code);
  return el(
    "div",
    { class: "problem", role: "alert" },
    el("p", {}, describe(problem.code)),
    isExplained && el("p", { class: "quote" }, problem.detail),
    !isExplained &&
      problem.detail !== "" &&
      // Why a game did not start is often something the player can change.
      el("details", { open: problem.code === "game_failed" }, el("summary", {}, t("problem.detail")), el("p", {}, problem.detail)),
  );
}

/**
 * A dialog over everything but the title bar, so that the window can always be
 * moved and closed. `close` removes it.
 */
export function openDialog(title: string, canCancel: boolean, onCancel = () => {}) {
  const body = el("div", { class: "dialog-body" });
  const heading = el("h2", { id: "dialog-title" }, title);
  const dialog = el("dialog", { "aria-labelledby": "dialog-title", "aria-modal": "true" }, heading, body);
  const overlay = el("div", { class: "overlay" }, dialog);
  const behind = [...document.querySelectorAll<HTMLElement>(".body, .overlay")].filter((element) => !element.inert);
  const focused = document.activeElement;
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !canCancel || overlay.inert) return;
    // The dialog behind this one stays open.
    event.stopImmediatePropagation();
    close();
    onCancel();
  };
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    overlay.remove();
    for (const element of behind) element.inert = false;
    if (focused instanceof HTMLElement) focused.focus();
  };
  for (const element of behind) element.inert = true;
  document.addEventListener("keydown", onKey, true);
  document.body.append(overlay);
  dialog.show();
  return { body, heading, close };
}

/** Runs an action of a form once at a time and shows what went wrong. */
function submit(form: HTMLFormElement, action: () => Promise<void>) {
  const place = el("div", { class: "form-problem" });
  form.querySelector(".actions")!.before(place);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (form.inert) return;
    form.inert = true;
    place.replaceChildren();
    try {
      await action();
    } catch (error) {
      place.replaceChildren(problemView(toProblem(error)));
    } finally {
      form.inert = false;
    }
  });
}

function nicknameField(value: string): HTMLInputElement {
  return el("input", { value, maxlength: 24, required: true, autocomplete: "off", spellcheck: "false" });
}

/** Leads to a player. Resolves when there is one. */
export function welcome(engine: Engine, player: Player): Promise<void> {
  return player.in_service ? welcomeInService(engine, player) : welcomeInFile(engine, player);
}

/** The window of the service makes the player, or takes it from this launcher. */
function welcomeInService(engine: Engine, player: Player): Promise<void> {
  return new Promise((resolve) => {
    const kind = player.state === "unmoved" ? "move" : "service";
    const { body, close } = openDialog(t(`${kind}.title`), false);
    const nickname = nicknameField(player.settings.nickname);
    const form = el(
      "form",
      {},
      el("p", {}, t(`${kind}.text`)),
      el("p", {}, t("service.window")),
      el("label", {}, t("welcome.nickname"), nickname),
      el("div", { class: "actions" }, el("button", { class: "primary" }, t("continue"))),
    );
    submit(form, async () => {
      const { settings } = await engine.player();
      await engine.changeSettings({ ...settings, nickname: nickname.value.trim() });
      // Another launcher may have made the player already.
      if (player.state !== "ready") await engine.openWords();
      close();
      resolve();
    });
    body.replaceChildren(form);
    nickname.focus();
  });
}

function welcomeInFile(engine: Engine, player: Player): Promise<void> {
  return new Promise((resolve) => {
    const { body, heading, close } = openDialog(t("welcome.title"), false);
    const nickname = nicknameField(player.settings.nickname);

    const saveNickname = () =>
      engine.changeSettings({ ...player.settings, nickname: nickname.value.trim() });

    const start = () => {
      heading.textContent = t("welcome.title");
      const form = el(
        "form",
        {},
        el("p", {}, t("welcome.text")),
        el("label", {}, t("welcome.nickname"), nickname),
        el(
          "div",
          { class: "actions" },
          el("button", { type: "button", class: "quiet", onclick: restore }, t("welcome.restore")),
          el("button", { class: "primary" }, t("welcome.create")),
        ),
      );
      submit(form, async () => {
        await saveNickname();
        await engine.createPlayer();
        close();
        await showPhraseHere(engine);
        resolve();
      });
      body.replaceChildren(form);
      nickname.focus();
    };

    const restore = () => {
      heading.textContent = t("restore.title");
      const words = el("textarea", {
        rows: 4,
        required: true,
        autocomplete: "off",
        spellcheck: "false",
        "aria-label": t("restore.text"),
      });
      const form = el(
        "form",
        {},
        el("p", {}, t("restore.text")),
        words,
        el("label", {}, t("welcome.nickname"), nickname),
        el(
          "div",
          { class: "actions" },
          el("button", { type: "button", class: "quiet", onclick: start }, t("back")),
          el("button", { class: "primary" }, t("restore.action")),
        ),
      );
      submit(form, async () => {
        await saveNickname();
        await engine.restorePlayer(words.value);
        close();
        resolve();
      });
      body.replaceChildren(form);
      words.focus();
    };

    start();
  });
}

/** Shows the recovery phrase, here or in the window of the service. */
export function showPhrase(engine: Engine, player: Player): Promise<void> {
  return player.in_service ? showPhraseInService(engine) : showPhraseHere(engine);
}

async function showPhraseInService(engine: Engine): Promise<void> {
  const { body, close } = openDialog(t("phrase.title"), false);
  body.replaceChildren(el("p", { role: "status" }, t("service.window")));
  try {
    await engine.openWords();
  } catch (error) {
    const problem = toProblem(error);
    // Whoever removes the player in the window knows that it is gone.
    if (problem.code !== "no_player") {
      await new Promise<void>((resolve) => {
        const done = el("button", { type: "button", class: "primary", onclick: () => resolve() }, t("close"));
        body.replaceChildren(problemView(problem), el("div", { class: "actions" }, done));
        done.focus();
      });
    }
  }
  close();
}

/** Asks as well whether it is written down. */
async function showPhraseHere(engine: Engine): Promise<void> {
  const [phrase, player] = await Promise.all([engine.phrase(), engine.player()]);
  return new Promise((resolve) => {
    const finish = () => {
      close();
      resolve();
    };
    const { body, close } = openDialog(t("phrase.title"), true, resolve);
    const saved = el("input", { type: "checkbox", checked: player.settings.phrase_saved });
    const form = el(
      "form",
      {},
      el("p", {}, t("phrase.text")),
      el("ol", { class: "phrase" }, ...phrase.split(" ").map((word) => el("li", {}, word))),
      el("p", { class: "warning" }, t("phrase.warning")),
      el("label", { class: "check" }, saved, t("phrase.saved")),
      el("div", { class: "actions" }, el("button", { class: "primary" }, t("continue"))),
    );
    submit(form, async () => {
      await engine.changeSettings({ ...player.settings, phrase_saved: saved.checked });
      finish();
    });
    body.replaceChildren(form);
  });
}

/** Resolves with true if something was changed. */
export function showSettings(engine: Engine, look: Look, player: Player): Promise<boolean> {
  return new Promise((resolve) => {
    const { body, close } = openDialog(t("settings"), true, () => resolve(false));
    const finish = (isChanged: boolean) => {
      close();
      resolve(isChanged);
    };
    const settings = { ...player.settings };
    const nickname = nicknameField(settings.nickname);
    const language = el(
      "select",
      {},
      el("option", { value: "" }, t("settings.language_system")),
      ...Object.entries(LANGUAGES).map(([code, texts]) => el("option", { value: code }, texts.language)),
    );
    language.value = settings.language ?? "";
    const directory = el("output", {}, settings.game_directory ?? "");
    const find = async (again: boolean) => {
      directory.textContent = t("game.searching");
      const found = await engine.findGame(again).catch(() => null);
      // The player may have chosen a folder in the meantime.
      directory.textContent = settings.game_directory ?? found ?? t("game.missing");
    };
    if (look.asks_for_game && settings.game_directory === null) void find(false);
    const findAgain = () => {
      settings.game_directory = null;
      void find(true);
    };
    const choose = async () => {
      const chosen = await engine.chooseDirectory();
      if (chosen === null) return;
      settings.game_directory = chosen;
      directory.textContent = chosen;
    };
    const layer = el("select", { "aria-label": t("settings.layer") });
    const layerOption = ({ program, name, note, is_ready }: Omit<Layer, "is_chosen">) => {
      const text = [name, note, !is_ready && t("settings.layer_gone")].filter(Boolean).join(" · ");
      return el("option", { value: program, title: program }, text);
    };
    const findLayers = async (again: boolean) => {
      layer.replaceChildren(el("option", { value: "" }, t("layer.searching")));
      const layers = await engine.layers(again).catch(() => []);
      // The player may have added one in the meantime.
      const added = [...layer.options].filter((option) => option.value === settings.layer && option.value);
      const isListed = layers.some(({ program }) => program === settings.layer);
      layer.replaceChildren(...layers.map(layerOption), ...(isListed ? [] : added));
      if (layer.length === 0) layer.append(el("option", { value: "" }, t("settings.layer_none")));
      layer.value = settings.layer ?? layers.find(({ is_chosen }) => is_chosen)?.program ?? "";
    };
    if (look.uses_layers) void findLayers(false);
    layer.addEventListener("change", () => {
      settings.layer = layer.value || null;
    });
    const addLayer = async () => {
      const program = await engine.chooseProgram();
      if (program === null) return;
      const isKnown = [...layer.options].some((option) => option.value === program);
      if (!isKnown) {
        settings.added_layers = [...settings.added_layers, program];
        const name = program.split(/[\\/]/).at(-1)!;
        layer.append(layerOption({ program, name, note: "", is_ready: true }));
      }
      settings.layer = program;
      layer.value = program;
    };
    const phrase = async () => {
      await showPhrase(engine, player);
      // The player can be removed there, and then a new one is needed first.
      if ((await engine.player()).state !== "ready") finish(true);
    };
    const form = el(
      "form",
      {},
      el("label", {}, t("settings.nickname"), nickname),
      el("label", {}, t("settings.language"), language),
      look.asks_for_game &&
        el(
          "div",
          { class: "field" },
          t("settings.game"),
          el(
            "div",
            { class: "row" },
            directory,
            el("button", { type: "button", onclick: findAgain }, t("settings.find")),
            el("button", { type: "button", onclick: choose }, t("settings.choose")),
          ),
        ),
      look.uses_layers &&
        el(
          "div",
          { class: "field" },
          t("settings.layer"),
          el(
            "div",
            { class: "row" },
            layer,
            el("button", { type: "button", onclick: () => void findLayers(true) }, t("settings.find")),
            el("button", { type: "button", onclick: addLayer }, t("settings.add")),
          ),
          el("p", { class: "hint" }, t("settings.layer_hint")),
        ),
      player.state === "ready" &&
        el(
          "div",
          { class: "field" },
          t("settings.key"),
          el(
            "div",
            { class: "row" },
            el("button", { type: "button", onclick: () => void phrase() }, t("phrase.show")),
          ),
        ),
      el(
        "div",
        { class: "actions" },
        el("button", { type: "button", class: "quiet", onclick: () => finish(false) }, t("cancel")),
        el("button", { class: "primary" }, t("save")),
      ),
    );
    submit(form, async () => {
      // The phrase may have been confirmed while this window was open.
      const { phrase_saved } = (await engine.player()).settings;
      await engine.changeSettings({
        ...settings,
        phrase_saved,
        nickname: nickname.value.trim(),
        language: language.value || null,
      });
      chooseLanguage(language.value || null, navigator.languages);
      finish(true);
    });
    body.replaceChildren(form);
  });
}

/** Signs in and starts the game. */
export function playDialog(engine: Engine, server: { id: string; name: string }, onPlayed: () => void) {
  const { body, close } = openDialog(server.name, false);
  const button = (text: string, isPrimary: boolean, onclick: () => void) =>
    el("button", { type: "button", class: isPrimary ? "primary" : "quiet", onclick }, text);

  const attempt = async (acceptUnknown: boolean) => {
    const status = el("p", { class: "stage", role: "status" }, t("stage.signing_in"));
    body.replaceChildren(status);
    try {
      await engine.play(server.id, acceptUnknown, (stage) => {
        status.textContent = t(`stage.${stage}`);
        status.classList.toggle("running", stage === "running");
      });
      close();
    } catch (error) {
      const problem = toProblem(error);
      const isQuestion = problem.code === "unknown_fit";
      const isFinal = problem.code === "refused" || problem.code === "does_not_fit";
      body.replaceChildren(
        problemView(problem),
        el(
          "div",
          { class: "actions" },
          button(isQuestion ? t("cancel") : t("close"), isFinal, close),
          !isFinal && button(t(isQuestion ? "try_anyway" : "again"), true, () => void attempt(isQuestion)),
        ),
      );
    }
    onPlayed();
  };
  void attempt(false);
}
