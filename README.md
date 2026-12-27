# 🌀 Meet Powers — Gesture Exit FX

A **100% local** Chrome extension for Google Meet that uses real-time MediaPipe hand and face tracking to trigger gesture-based vanish and reappear effects—no cloud servers, no API keys, and no external video uploads.

## ✨ Features

- **🫰 Thanos Snap** — Pinch and snap your fingers to dust away from your camera feed, then snap again to reappear.
- **🔵 Space Stone Portal** — Clench your fist for 1 second to open a blue portal and vanish into it; clench again to step back out.
- **✨ Auto Mode** — Listens for both gestures automatically without switching modes *(experimental—you can also lock onto a single power anytime)*.
- **🖼️ Clean Background Capture** — Captures a snapshot of your empty room with a 3-second countdown for a seamless vanish effect.
- **🧪 Built-in Practice Studio** — Includes a dedicated local test page with a MediaPipe debug overlay so you can calibrate your gestures before joining a meeting.
- **🔒 100% Local & Private** — Runs entirely on your device using local WebAssembly (WASM) and MediaPipe `.task` models. Uses **zero internet data** at runtime and **zero background battery** when Google Meet and the Practice Page are closed.

## 🌐 Supported Browsers

Works on any Chromium-based desktop browser (macOS and Windows):
- Google Chrome
- Brave
- Microsoft Edge
- Arc / Vivaldi

*(Not directly supported on Safari.)*

---

## 🛠️ Prerequisites

You only need one tool installed for the initial setup:
- **[Node.js (LTS)](https://nodejs.org/)** — Used once to download the local MediaPipe AI models and WASM runtime. After setup, the browser runs everything on its own.

---

## 🚀 Installation & Setup

### 1. Download the Project

**Option A — Using Git:**
```bash
git clone [https://github.com/shubham-325/meet-powers-ext.git](https://github.com/shubham-325/meet-powers-ext.git)
cd meet-powers-ext
```

**Option B — Without Git:**
Click the green **Code** button at the top of this page → **Download ZIP**, then unzip the folder on your computer.

### 2. Download Local MediaPipe AI Files (One-Time Setup)

Open a terminal inside the project folder and run:

```bash
npm install
npm run setup
```

This runs `setup-assets.mjs`, which automatically:
- Copies the MediaPipe JS bundle and WASM runtime into `vendor/mediapipe/`
- Downloads `hand_landmarker.task` and `face_landmarker.task` into `models/`

Wait until you see: `Setup complete! Load this folder as an unpacked extension in chrome://extensions.`

### 3. Load the Extension into Chrome (or Brave / Edge / Arc)

1. Open `chrome://extensions` in your browser *(or `brave://extensions` / `edge://extensions`)*.
2. Turn **ON** **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked**.
4. Select the project folder (the folder containing `manifest.json`).

---

## 🎮 How to Use

### Option 1: Try the Practice Page First (Recommended)
1. Click the **Meet Powers** icon in your browser toolbar (click the puzzle-piece icon if it is hidden).
2. Click **Open Practice Page** and allow camera access.
3. Click **Capture BG** (or press `Option + B` / `Alt + B`) and step out of frame during the 3-second countdown so the extension captures your clean background.
4. Step back in and try snapping or clenching your fist for 1 second!

### Option 2: Use in Google Meet
1. Open [Google Meet](https://meet.google.com/) and start or join a meeting with your camera enabled.
2. Click the floating **Powers** button in the bottom-right corner (or press `Option + P` / `Alt + P`).
3. Capture your clean background, pick your gesture mode, and trigger your vanish effects live on camera.

---

## ⌨️ Keyboard Shortcuts

> **Windows users:** The on-screen buttons show the Mac `⌥` (Option) symbol, but every shortcut works automatically on Windows using **`Alt`** instead of **`Option`**.

| Mac Shortcut | Windows Shortcut | Action |
| :--- | :--- | :--- |
| `Option + P` | `Alt + P` | Toggle floating Meet Powers panel |
| `Option + B` | `Alt + B` | Capture clean background (3s countdown) |
| `Option + R` | `Alt + R` | Manually reappear into frame |
| `Option + T` | `Alt + T` | Manual vanish trigger |
| `Option + A` | `Alt + A` | Auto Mode (Snap + Space Portal) |
| `Option + 1` | `Alt + 1` | Thanos Snap only |
| `Option + 2` | `Alt + 2` | Space Stone Portal only (1s fist hold) |
| `Option + 0` | `Alt + 0` | Off — Normal camera (pauses AI tracking) |

---

## 📁 Project Structure

```text
meet-powers-ext/
├── manifest.json              # Chrome Extension Manifest V3 config
├── package.json               # Node dependencies & setup script
├── setup-assets.mjs           # One-time downloader for local MediaPipe WASM & models
├── models/                    # Created by `npm run setup` (ignored in Git)
├── vendor/mediapipe/          # Created by `npm run setup` (ignored in Git)
└── src/
    ├── shared/
    │   ├── powers.js          # Power registry, gesture math & canvas exit FX
    │   └── compositor.js      # Background capture & 30 FPS video compositor
    ├── engine/
    │   ├── engine.html        # Hidden local iframe hosting MediaPipe
    │   └── engine.js          # HandLandmarker + FaceLandmarker inference runner
    ├── content/
    │   ├── meet-hook.js       # Google Meet camera stream interceptor
    │   └── ui-overlay.js      # Floating panel UI & keyboard shortcuts
    ├── practice/
    │   ├── practice.html      # Local sandbox & calibration page
    │   └── practice.js
    └── popup/
        ├── popup.html         # Browser toolbar popup
        └── popup.js
```

---

## 🔧 Troubleshooting

- **Black camera screen on macOS (especially in Brave):** Open **System Settings → Privacy & Security → Camera**, enable your browser, then quit and reopen it.
- **Model Load Error:** Make sure you ran both `npm install` and `npm run setup` so the `models/` and `vendor/` folders exist inside the project folder, then click **Reload (↺)** on the extension card in `chrome://extensions`.
- **Want to save battery during a long meeting?** Press `Option + 0` (`Alt + 0` on Windows) to pause gesture tracking without leaving your call.

---

## 📄 Privacy & Disclaimer

- **Privacy:** All camera frames and AI hand/face landmarks are processed locally inside your browser. No video or data ever leaves your computer.
- **Third-Party AI:** Powered by Google's `@mediapipe/tasks-vision` (Apache 2.0 License).
- **Disclaimer:** This is an independent open-source project and is not affiliated with, endorsed by, or connected to Google or Google Meet.
