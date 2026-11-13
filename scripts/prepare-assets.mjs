// Copies the MediaPipe WASM runtime out of node_modules so the app is fully
// self-hosted (no CDN at runtime). public/vendor is gitignored.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const to = join(root, "public/vendor/mediapipe");
mkdirSync(to, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  cpSync(join(from, f), join(to, f));
}
console.log("mediapipe wasm → public/vendor/mediapipe");
