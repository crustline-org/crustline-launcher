// Flags for the languages of servers. A flag stands for a country and not for a
// language, so the name of the language is always there as well.
import { el } from "./dom";
import { svg } from "./icons";

const [WIDTH, HEIGHT] = [60, 40];

function stripes(isUpright: boolean, colors: string[], parts = colors.map(() => 1)): string {
  const total = parts.reduce((sum, part) => sum + part, 0);
  let start = 0;
  const bands = colors.map((color, index) => {
    const [from, size] = [start / total, parts[index]! / total];
    start += parts[index]!;
    return isUpright
      ? `<rect x="${from * WIDTH}" width="${size * WIDTH + 0.2}" height="${HEIGHT}" fill="${color}"/>`
      : `<rect y="${from * HEIGHT}" width="${WIDTH}" height="${size * HEIGHT + 0.2}" fill="${color}"/>`;
  });
  return bands.join("");
}

const lying = (...colors: string[]) => stripes(false, colors);
const upright = (...colors: string[]) => stripes(true, colors);

function nordic(ground: string, cross: string, inner?: string): string {
  const path = '<path d="M21 0v40M0 20h60"';
  return (
    `<rect width="60" height="40" fill="${ground}"/>${path} stroke="${cross}" stroke-width="9"/>` +
    (inner ? `${path} stroke="${inner}" stroke-width="4.5"/>` : "")
  );
}

/** By ISO 639 code. A language that is missing here is shown as its code. */
const FLAGS: Record<string, string> = {
  en:
    '<rect width="60" height="40" fill="#1f3a7a"/>' +
    '<path d="M0 0l60 40M60 0L0 40" stroke="#fff" stroke-width="8"/>' +
    '<path d="M0 0l60 40M60 0L0 40" stroke="#c8343f" stroke-width="3"/>' +
    '<path d="M30 0v40M0 20h60" stroke="#fff" stroke-width="13"/>' +
    '<path d="M30 0v40M0 20h60" stroke="#c8343f" stroke-width="7"/>',
  ru: lying("#f4f5f7", "#2f55a4", "#cf3a3a"),
  uk: lying("#2f6fc0", "#f2c744"),
  de: lying("#22242a", "#cf3a3a", "#f2c744"),
  pl: lying("#f4f5f7", "#d1344a"),
  es: stripes(false, ["#c8343f", "#f2c744", "#c8343f"], [1, 2, 1]),
  fr: upright("#2b4a94", "#f4f5f7", "#d43a45"),
  it: upright("#2f8a55", "#f4f5f7", "#cf3a3a"),
  pt: stripes(true, ["#2a7a48", "#cf3a3a"], [2, 3]) + '<circle cx="24" cy="20" r="7" fill="#f2c744"/>',
  nl: lying("#b5323c", "#f4f5f7", "#2b4a94"),
  ro: upright("#2b4a94", "#f2c744", "#cf3a3a"),
  hu: lying("#c93b48", "#f4f5f7", "#437a56"),
  bg: lying("#f4f5f7", "#2f8a65", "#cf3a3a"),
  lt: lying("#f2c744", "#2f7a50", "#b83440"),
  lv: stripes(false, ["#93303c", "#f4f5f7", "#93303c"], [2, 1, 2]),
  et: lying("#3a7cc4", "#22242a", "#f4f5f7"),
  cs: lying("#f4f5f7", "#cf3a3a") + '<path d="M0 0l30 20L0 40z" fill="#2b4a80"/>',
  sv: nordic("#2a6296", "#f2c744"),
  fi: nordic("#f4f5f7", "#2b4a86"),
  da: nordic("#c8343f", "#f4f5f7"),
  no: nordic("#c0333f", "#f4f5f7", "#26396b"),
  tr:
    '<rect width="60" height="40" fill="#d1343f"/><circle cx="23" cy="20" r="10" fill="#fff"/>' +
    '<circle cx="26" cy="20" r="8" fill="#d1343f"/>' +
    '<path d="M39 14.8l-3.1 9.6 8.2-5.9H33.9l8.2 5.9z" fill="#fff"/>',
};

/** "German" or "Deutsch", depending on the language of the interface. */
export function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames([document.documentElement.lang], { type: "language" }).of(code);
    return name ? name.charAt(0).toLocaleUpperCase() + name.slice(1) : code;
  } catch {
    return code;
  }
}

export function flag(code: string): HTMLElement {
  const name = languageName(code);
  if (!Object.hasOwn(FLAGS, code)) return el("span", { class: "tag", title: name }, code.toUpperCase());
  const picture = svg(`0 0 ${WIDTH} ${HEIGHT}`, FLAGS[code]!, "flag");
  return el("span", { role: "img", "aria-label": name, title: name, class: "flag-box" }, picture);
}
