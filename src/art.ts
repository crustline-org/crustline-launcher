// A landscape for each server, drawn from its ServerID. Servers cannot publish
// pictures yet, and this way none has to be loaded from a stranger.
import { svg } from "./icons";

/** Sky below and above, then the hills from far to near. */
const PALETTES = [
  ["#f2c48a", "#e59a6c", "#8f5f7a", "#4a4672", "#2c3157"],
  ["#bfe0e6", "#7fb7c7", "#3f7f97", "#285a78", "#1c3d5c"],
  ["#f3d9b0", "#d8a86c", "#9c6b46", "#6a4636", "#40302e"],
  ["#d9c7e8", "#a98fc9", "#6c5aa0", "#473f7c", "#2a2a57"],
  ["#cfe6c4", "#93c08d", "#56916a", "#356a54", "#214840"],
  ["#f5c9c0", "#e08f86", "#b05a68", "#783f5a", "#472b47"],
  ["#dfe6ee", "#a9bdd4", "#7089ad", "#465f8a", "#2a3d63"],
] as const;
const STEPS = 24;

function hill(width: number, height: number, top: number, swing: number, waves: number, phase: number): string {
  const points = Array.from({ length: STEPS + 1 }, (_, step) => {
    const angle = (step / STEPS) * waves;
    const rise = Math.sin(angle + phase) + 0.35 * Math.sin(angle * 2.3 + phase * 2);
    return `L${((step / STEPS) * width).toFixed(1)} ${(height * (top + swing * rise)).toFixed(1)}`;
  });
  return `M0 ${height}${points.join("")}L${width} ${height}Z`;
}

export function art(id: string, width: number, height: number): SVGSVGElement {
  // The id is a hash, so its beginning is random enough. Wrong digits give 0.
  const [color, seed] = [parseInt(id.slice(0, 4), 16) || 0, parseInt(id.slice(4, 8), 16) || 0];
  const [low, high, far, middle, near] = PALETTES[color % PALETTES.length]!;
  const gradient = `sky-${color % PALETTES.length}-${width}`;
  const layer = (color: string, ...shape: [number, number, number, number]) =>
    `<path d="${hill(width, height, ...shape)}" fill="${color}"/>`;
  return svg(
    `0 0 ${width} ${height}`,
    `<defs><linearGradient id="${gradient}" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="${high}"/><stop offset="1" stop-color="${low}"/></linearGradient></defs>` +
      `<rect width="${width}" height="${height}" fill="url(#${gradient})"/>` +
      `<circle cx="${width * (0.52 + (seed % 5) * 0.05)}" cy="${height * 0.42}" r="${height * 0.17}" fill="${low}"/>` +
      layer(far, 0.58, 0.07, 5, seed) +
      layer(middle, 0.7, 0.08, 7, seed * 1.7) +
      layer(near, 0.84, 0.05, 9, seed * 0.6),
    "art",
  );
}
