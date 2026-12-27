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

/**
 * Builds the service that holds the player, from the same revision of
 * crustline-core as the engine. The launcher installs it on the first start.
 */
function service() {
  const manifest = readFileSync(join(root, "Cargo.toml"), "utf8");
  const [, url, revision] = /^crustline-chip = \{ git = "(.*)", rev = "(\w+)" \}/m.exec(manifest);
  const target = join(root, "target", "service");
  const { status, error } = spawnSync(
    "cargo",
    ["install", "--locked", "--force", "--git", url, "--rev", revision, "--root", target, "crustline-chip"],
    // Players may lack the C runtime.
    { cwd: root, stdio: "inherit", env: { ...process.env, RUSTFLAGS: "-C target-feature=+crt-static" } },
  );
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
  // As seen from src-tauri.
  return "../target/service/bin/crustline-chip.exe";
}

// Square, at least 512 pixels wide, PNG or SVG.
const icon = ["icon.svg", "icon.png"].map((name) => join(root, "brand", name)).find(existsSync);
if (icon) run("icon", icon, "--output", join(root, "src-tauri", "icons"));

const config = {
  productName: brand.name,
  identifier: brand.id,
  ...(process.platform === "win32" && { bundle: { resources: { [service()]: "crustline-chip.exe" } } }),
};
run("build", "--config", JSON.stringify(config), ...process.argv.slice(2));
