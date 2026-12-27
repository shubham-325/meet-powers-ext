(() => {
  if (globalThis.__MEET_POWERS_HOOKED__) return;
  globalThis.__MEET_POWERS_HOOKED__ = true;

  const NS = globalThis.__MEET_POWERS__;
  const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);

  let enginePort = null;
  let modelStatus = "loading";
  let inferenceBusy = false;
  let activeSession = null;
  let desiredPowerId = NS.DEFAULT_POWER_ID || "auto";

  function dispatchState(snapshot) {
    window.dispatchEvent(
      new CustomEvent("meet-powers:state", {
        detail: {
          ...snapshot,
          cameraActive: Boolean(activeSession),
        },
      })
    );
  }

  function emitIdleState() {
    dispatchState({
      mode: "live",
      activePowerId: desiredPowerId,
      modelStatus,
      hasBackground: false,
      bgThumbnail: null,
      holdProgress: 0,
      debugReason: "Waiting for Google Meet camera...",
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.source === "meet-powers-bridge" && event.data.type === "INIT_PORT" && event.ports[0]) {
      enginePort = event.ports[0];
      enginePort.onmessage = (e) => {
        const msg = e.data;
        if (!msg) return;
        if (msg.type === "STATUS") {
          modelStatus = msg.status;
          if (activeSession) activeSession.compositor.setModelStatus(modelStatus);
          else emitIdleState();
        } else if (msg.type === "RESULT") {
          inferenceBusy = false;
          if (activeSession) {
            activeSession.compositor.handleTrackingResult(msg.tracking);
          }
        }
      };
      enginePort.start();
      if (activeSession) activeSession.compositor.emitState(true);
      else emitIdleState();
    }
  });

  window.addEventListener("meet-powers:command", (event) => {
    const cmd = event.detail;
    if (!cmd) return;

    switch (cmd.action) {
      case "select-power":
        desiredPowerId = cmd.powerId || "none";
        if (activeSession) activeSession.compositor.setPower(desiredPowerId);
        else emitIdleState();
        break;
      case "capture-bg":
        if (activeSession) activeSession.compositor.startBackgroundCapture(cmd.seconds ?? 3);
        break;
      case "reappear":
        if (activeSession) activeSession.compositor.reappear();
        break;
      case "manual-trigger":
        if (activeSession) activeSession.compositor.triggerVanish();
        break;
      case "request-state":
        if (activeSession) activeSession.compositor.emitState(true);
        else emitIdleState();
        break;
    }
  });

  function startSession(realStream) {
    const prevBgCanvas = activeSession?.compositor?.hasBackground
      ? activeSession.compositor.bgCanvas
      : null;
    const prevBgThumb = activeSession?.compositor?.bgThumbnail || null;

    const realVideoTrack = realStream.getVideoTracks()[0];
    const settings = realVideoTrack.getSettings ? realVideoTrack.getSettings() : {};
    const initW = settings.width || 1280;
    const initH = settings.height || 720;

    const hiddenVideo = document.createElement("video");
    hiddenVideo.muted = true;
    hiddenVideo.playsInline = true;
    hiddenVideo.autoplay = true;
    hiddenVideo.srcObject = new MediaStream([realVideoTrack]);
    hiddenVideo.play().catch(() => {});

    const outputCanvas = document.createElement("canvas");
    outputCanvas.width = initW;
    outputCanvas.height = initH;

    const compositor = new NS.VideoCompositor({
      outputCanvas,
      sourceVideo: hiddenVideo,
      onStateChange: (snapshot) => dispatchState(snapshot),
    });

    compositor.setModelStatus(modelStatus);
    compositor.setPower(desiredPowerId);

    if (prevBgCanvas) {
      compositor.bgCanvas.width = prevBgCanvas.width;
      compositor.bgCanvas.height = prevBgCanvas.height;
      compositor.bgCtx.drawImage(prevBgCanvas, 0, 0);
      compositor.hasBackground = true;
      compositor.bgThumbnail = prevBgThumb;
    }

    compositor.start();

    // Keep watching at ~15 FPS in BOTH "live" (to vanish) AND "vanished" (to reappear!)
    const inferenceTimer = setInterval(async () => {
      if (!enginePort || modelStatus !== "ready" || inferenceBusy) return;
      if (compositor.activePowerId === "none") return;
      if (compositor.mode !== "live" && compositor.mode !== "vanished") return;
      if (hiddenVideo.readyState < 2 || hiddenVideo.videoWidth === 0) return;

      inferenceBusy = true;
      try {
        const bitmap = await createImageBitmap(hiddenVideo, {
          resizeWidth: 320,
          resizeHeight: 180,
          resizeQuality: "low",
        });
        enginePort.postMessage(
          {
            type: "FRAME",
            bitmap,
            timestamp: performance.now(),
            activePowerId: compositor.activePowerId,
          },
          [bitmap]
        );
      } catch {
        inferenceBusy = false;
      }
    }, 66);

    const processedStream = outputCanvas.captureStream(30);
    const processedVideoTrack = processedStream.getVideoTracks()[0];

    for (const audioTrack of realStream.getAudioTracks()) {
      processedStream.addTrack(audioTrack);
    }

    const session = {
      compositor,
      cleanup() {
        clearInterval(inferenceTimer);
        compositor.stop();
        hiddenVideo.pause();
        hiddenVideo.srcObject = null;
        if (realVideoTrack.readyState === "live") {
          realVideoTrack.stop();
        }
        if (activeSession === session) {
          activeSession = null;
          emitIdleState();
        }
      },
    };

    const origStop = processedVideoTrack.stop.bind(processedVideoTrack);
    processedVideoTrack.stop = () => {
      origStop();
      session.cleanup();
    };
    realVideoTrack.addEventListener("ended", () => session.cleanup());

    activeSession = session;
    compositor.emitState(true);
    return processedStream;
  }

  navigator.mediaDevices.getUserMedia = async function patchedGetUserMedia(constraints) {
    const realStream = await originalGetUserMedia(constraints);
    if (!constraints || !constraints.video || realStream.getVideoTracks().length === 0) {
      return realStream;
    }
    try {
      return startSession(realStream);
    } catch (err) {
      console.error("[MeetPowers] Falling back to raw camera stream:", err);
      return realStream;
    }
  };
})();
