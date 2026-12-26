import { defineConfig } from "vite";

export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**", "**/target/**"] } },
  // The page runs only in the web view of the system.
  build: { target: ["chrome120", "safari16"] },
});
