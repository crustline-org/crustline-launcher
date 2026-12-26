// Builds the installer with the name, the identifier and the icon of the brand.
//
// Usage: npm run build -- [options of `tauri build`]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const brand = JSON.parse(readFileSync(join(root, "brand", "brand.json"), "utf8"));
const tauri = join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");

function run(...args) {
  const { status, error } = spawnSync(process.execPath, [tauri, ...args], { cwd: root, stdio: "inherit" });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

// Square, at least 512 pixels wide, PNG or SVG.
const icon = ["icon.svg", "icon.png"].map((name) => join(root, "brand", name)).find(existsSync);
if (icon) run("icon", icon, "--output", join(root, "src-tauri", "icons"));

const config = {
  productName: brand.name,
  identifier: brand.id,
};
run("build", "--config", JSON.stringify(config), ...process.argv.slice(2));
