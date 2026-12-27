import {
  FilesetResolver,
  HandLandmarker,
  FaceLandmarker,
} from "../../vendor/mediapipe/vision_bundle.mjs";

const NS = globalThis.__MEET_POWERS__;

let handLandmarker = null;
let faceLandmarker = null;
let ready = false;
let initPromise = null;
let lastTimestampMs = 0;

async function initModels() {
  if (ready) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const wasmUrl = chrome.runtime.getURL("vendor/mediapipe/wasm");
    const handModelUrl = chrome.runtime.getURL("models/hand_landmarker.task");
    const faceModelUrl = chrome.runtime.getURL("models/face_landmarker.task");

    const vision = await FilesetResolver.forVisionTasks(wasmUrl);

    async function createWithFallback(factory, options) {
      try {
        return await factory(vision, {
          ...options,
          baseOptions: { ...options.baseOptions, delegate: "GPU" },
        });
      } catch (gpuErr) {
        console.warn("[MeetPowers] GPU delegate failed, falling back to CPU:", gpuErr);
        return await factory(vision, {
          ...options,
          baseOptions: { ...options.baseOptions, delegate: "CPU" },
        });
      }
    }

    [handLandmarker, faceLandmarker] = await Promise.all([
      createWithFallback(HandLandmarker.createFromOptions.bind(HandLandmarker), {
        baseOptions: { modelAssetPath: handModelUrl },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
      createWithFallback(FaceLandmarker.createFromOptions.bind(FaceLandmarker), {
        baseOptions: { modelAssetPath: faceModelUrl },
        runningMode: "VIDEO",
        numFaces: 1,
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputFaceBlendshapes: false,
      }),
    ]);

    ready = true;
  })();

  return initPromise;
}

function processBitmap(bitmap, rawTimestampMs, activePowerId, includeLandmarks = false) {
  try {
    if (!ready) return { powerId: null, gestureActive: false, debug: { reason: "Loading models..." } };

    const ts = Math.max(Math.floor(rawTimestampMs), lastTimestampMs + 1);
    lastTimestampMs = ts;

    const handResult = handLandmarker.detectForVideo(bitmap, ts);
    const faceResult = faceLandmarker.detectForVideo(bitmap, ts);

    const hands = handResult.landmarks || [];
    const faces = faceResult.faceLandmarks || [];

    const detection = NS.detectForMode(activePowerId, hands, faces);

    return {
      powerId: detection.powerId,
      gestureActive: detection.active,
      anchor: detection.anchor,
      debug: detection.debug,
      hands: includeLandmarks ? hands : undefined,
    };
  } finally {
    if (bitmap && typeof bitmap.close === "function") {
      bitmap.close();
    }
  }
}

function attachPort(port) {
  port.onmessage = async (event) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === "FRAME") {
      const tracking = processBitmap(
        msg.bitmap,
        msg.timestamp,
        msg.activePowerId,
        Boolean(msg.includeLandmarks)
      );
      port.postMessage({ type: "RESULT", tracking });
    }
  };

  initModels()
    .then(() => port.postMessage({ type: "STATUS", status: "ready" }))
    .catch((err) => {
      console.error("[MeetPowers] Failed to initialize MediaPipe:", err);
      port.postMessage({ type: "STATUS", status: "error", error: String(err) });
    });
}

window.addEventListener("message", (event) => {
  if (event.data && event.data.type === "INIT_ENGINE_PORT" && event.ports[0]) {
    attachPort(event.ports[0]);
  }
});

initModels().catch((err) => console.error("[MeetPowers] Pre-warm error:", err));
