import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MP_SRC = path.join(ROOT, "node_modules", "@mediapipe", "tasks-vision");
const VENDOR_DIR = path.join(ROOT, "vendor", "mediapipe");
const MODELS_DIR = path.join(ROOT, "models");

const MODELS = [
  {
    name: "hand_landmarker.task",
    url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  },
  {
    name: "face_landmarker.task",
    url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
  },
];

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

async function downloadFile(url, dest) {
  console.log(`Downloading ${path.basename(dest)}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buffer);
  console.log(`Saved ${(buffer.byteLength / 1024 / 1024).toFixed(2)} MB -> ${dest}`);
}

async function main() {
  if (!fs.existsSync(MP_SRC)) {
    throw new Error("Run `npm install` first to install @mediapipe/tasks-vision.");
  }

  fs.mkdirSync(VENDOR_DIR, { recursive: true });
  fs.mkdirSync(MODELS_DIR, { recursive: true });

  fs.copyFileSync(
    path.join(MP_SRC, "vision_bundle.mjs"),
    path.join(VENDOR_DIR, "vision_bundle.mjs")
  );
  copyDir(path.join(MP_SRC, "wasm"), path.join(VENDOR_DIR, "wasm"));
  console.log("Copied local MediaPipe ESM bundle and WASM runtime -> vendor/mediapipe/");

  for (const model of MODELS) {
    const dest = path.join(MODELS_DIR, model.name);
    if (fs.existsSync(dest)) {
      console.log(`Already exists: ${dest}`);
      continue;
    }
    await downloadFile(model.url, dest);
  }

  console.log("\nSetup complete! Load this folder as an unpacked extension in chrome://extensions.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
