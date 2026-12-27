import {
  FilesetResolver,
  HandLandmarker,
  FaceLandmarker,
} from "../../vendor/mediapipe/vision_bundle.mjs";

const NS = globalThis.__MEET_POWERS__;

const canvas = document.getElementById("previewCanvas");
const statusPill = document.getElementById("statusPill");
const chargeBar = document.getElementById("chargeBar");
const debugText = document.getElementById("debugText");
const powerList = document.getElementById("powerList");
const bgPreview = document.getElementById("bgPreview");
const captureBtn = document.getElementById("captureBtn");
const triggerBtn = document.getElementById("triggerBtn");
const reappearBtn = document.getElementById("reappearBtn");
const debugToggle = document.getElementById("debugToggle");

const hiddenVideo = document.createElement("video");
hiddenVideo.muted = true;
hiddenVideo.playsInline = true;
hiddenVideo.autoplay = true;

let handLandmarker = null;
let faceLandmarker = null;
let lastTs = 0;

const compositor = new NS.VideoCompositor({
  outputCanvas: canvas,
  sourceVideo: hiddenVideo,
  onStateChange: renderControls,
  mirrorPreview: true,
});
compositor.setDebugOverlay(debugToggle.checked);

function makeCard(iconText, titleText, hintText, isActive, onClick) {
  const btn = document.createElement("button");
  btn.className = `power-card${isActive ? " active" : ""}`;
  btn.onclick = onClick;

  const icon = document.createElement("span");
  icon.textContent = iconText;
  icon.style.fontSize = "20px";

  const info = document.createElement("div");
  const name = document.createElement("div");
  name.textContent = titleText;
  name.style.fontWeight = "700";
  name.style.fontSize = "13px";

  const hint = document.createElement("div");
  hint.textContent = hintText;
  hint.style.fontSize = "12px";
  hint.style.color = "#94a3b8";
  hint.style.marginTop = "2px";

  info.append(name, hint);
  btn.append(icon, info);
  return btn;
}

function renderControls(state) {
  chargeBar.style.width = `${Math.round((state.holdProgress || 0) * 100)}%`;
  debugText.textContent = state.debugReason || "Ready";

  if (state.mode === "vanished") {
    statusPill.textContent = "VANISHED — Snap or Clench Fist (1s) to reappear";
  } else if (state.mode === "capturing") {
    statusPill.textContent = "Capturing clean background...";
  } else if (state.modelStatus === "ready") {
    statusPill.textContent = "Local MediaPipe Ready (Auto)";
  } else if (state.modelStatus === "error") {
    statusPill.textContent = "Model Load Error — Check Console";
  }

  if (state.hasBackground && state.bgThumbnail) {
    bgPreview.src = state.bgThumbnail;
    bgPreview.style.display = "block";
  }

  powerList.textContent = "";

  // Auto mode (default) — Snap and Fist both work without switching!
  powerList.appendChild(
    makeCard(
      "✨",
      "Auto — All Gestures (⌥A)",
      "Snap OR Clench fist (1s) to vanish & reappear automatically",
      state.activePowerId === "auto",
      () => compositor.setPower("auto")
    )
  );

  for (const p of NS.POWERS) {
    powerList.appendChild(
      makeCard(
        p.icon,
        `${p.name} Only (⌥${p.shortcut})`,
        p.gestureHint,
        state.activePowerId === p.id,
        () => compositor.setPower(p.id)
      )
    );
  }

  powerList.appendChild(
    makeCard(
      "○",
      "Off — Normal Camera (⌥0)",
      "Pause gesture tracking",
      state.activePowerId === "none",
      () => compositor.setPower("none")
    )
  );
}

renderControls(compositor.getStateSnapshot());

captureBtn.addEventListener("click", () => compositor.startBackgroundCapture(3));
triggerBtn.addEventListener("click", () => compositor.triggerVanish());
reappearBtn.addEventListener("click", () => compositor.reappear());
debugToggle.addEventListener("change", () => compositor.setDebugOverlay(debugToggle.checked));

window.addEventListener("keydown", (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === "KeyB") { e.preventDefault(); compositor.startBackgroundCapture(3); }
  else if (e.code === "KeyT") { e.preventDefault(); compositor.triggerVanish(); }
  else if (e.code === "KeyR") { e.preventDefault(); compositor.reappear(); }
  else if (e.code === "KeyA") { e.preventDefault(); compositor.setPower("auto"); }
  else if (e.code === "Digit0") { e.preventDefault(); compositor.setPower("none"); }
  else if (e.code === "Digit1") { e.preventDefault(); compositor.setPower("thanos-snap"); }
  else if (e.code === "Digit2") { e.preventDefault(); compositor.setPower("space-portal"); }
});

async function startPractice() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    hiddenVideo.srcObject = stream;
    await hiddenVideo.play();
    compositor.start();

    const vision = await FilesetResolver.forVisionTasks(
      chrome.runtime.getURL("vendor/mediapipe/wasm")
    );

    const handOpts = {
      baseOptions: {
        modelAssetPath: chrome.runtime.getURL("models/hand_landmarker.task"),
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numHands: 2,
    };
    const faceOpts = {
      baseOptions: {
        modelAssetPath: chrome.runtime.getURL("models/face_landmarker.task"),
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numFaces: 1,
    };

    try {
      [handLandmarker, faceLandmarker] = await Promise.all([
        HandLandmarker.createFromOptions(vision, handOpts),
        FaceLandmarker.createFromOptions(vision, faceOpts),
      ]);
    } catch {
      handOpts.baseOptions.delegate = "CPU";
      faceOpts.baseOptions.delegate = "CPU";
      [handLandmarker, faceLandmarker] = await Promise.all([
        HandLandmarker.createFromOptions(vision, handOpts),
        FaceLandmarker.createFromOptions(vision, faceOpts),
      ]);
    }

    compositor.setModelStatus("ready");

    // 15 FPS local inference loop — stays active in BOTH "live" AND "vanished"!
    setInterval(() => {
      if (hiddenVideo.readyState < 2) return;
      if (compositor.activePowerId === "none") return;
      if (compositor.mode !== "live" && compositor.mode !== "vanished") return;

      const ts = Math.max(Math.floor(performance.now()), lastTs + 1);
      lastTs = ts;

      const handRes = handLandmarker.detectForVideo(hiddenVideo, ts);
      const faceRes = faceLandmarker.detectForVideo(hiddenVideo, ts);
      const hands = handRes.landmarks || [];
      const faces = faceRes.faceLandmarks || [];
      const det = NS.detectForMode(compositor.activePowerId, hands, faces);

      compositor.handleTrackingResult({
        powerId: det.powerId,
        gestureActive: det.active,
        anchor: det.anchor,
        debug: det.debug,
        hands,
      });
    }, 66);
  } catch (err) {
    console.error("[MeetPowers Practice]", err);
    compositor.setModelStatus("error");
    debugText.textContent = `Error: ${err.message}`;
  }
}

startPractice();
