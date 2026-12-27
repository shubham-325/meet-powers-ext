(() => {
  const NS = (globalThis.__MEET_POWERS__ = globalThis.__MEET_POWERS__ || {});

  class VideoCompositor {
    constructor({ outputCanvas, sourceVideo, onStateChange, mirrorPreview = false }) {
      this.canvas = outputCanvas;
      this.ctx = outputCanvas.getContext("2d", { alpha: false });
      this.video = sourceVideo;
      this.onStateChange = onStateChange || (() => {});
      this.mirrorPreview = Boolean(mirrorPreview);

      this.width = outputCanvas.width || 1280;
      this.height = outputCanvas.height || 720;

      this.bgCanvas = document.createElement("canvas");
      this.bgCanvas.width = this.width;
      this.bgCanvas.height = this.height;
      this.bgCtx = this.bgCanvas.getContext("2d", { willReadFrequently: true });
      this.hasBackground = false;
      this.bgThumbnail = null;

      this.departureCanvas = document.createElement("canvas");
      this.departureCanvas.width = this.width;
      this.departureCanvas.height = this.height;
      this.departureCtx = this.departureCanvas.getContext("2d", { willReadFrequently: true });

      this.subjectCanvas = document.createElement("canvas");
      this.subjectCanvas.width = this.width;
      this.subjectCanvas.height = this.height;
      this.subjectCtx = this.subjectCanvas.getContext("2d");

      this.grainCanvas = this._createGrainTile(128, 128);

      // Default to "auto" so Snap and Fist both work automatically
      this.mode = "live";
      this.activePowerId = NS.DEFAULT_POWER_ID || "auto";
      this.chargingPowerId = null;
      this.currentEffectPowerId = "thanos-snap";
      this.lastTriggeredPowerId = "thanos-snap";

      this.modelStatus = "loading";
      this.debugOverlay = false;

      this.holdStartMs = null;
      this.holdProgress = 0;
      this.requireRelease = false;
      this.lastAnchor = null;
      this.lastTracking = null;

      this.effectStartMs = 0;
      this.captureCountdownEndMs = 0;
      this.captureSamples = [];
      this.captureSampleTarget = 6;

      this._running = false;
      this._rafId = null;
      this._bgTimerId = null;
      this._lastStateEmitMs = 0;
    }

    _createGrainTile(w, h) {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      const img = g.createImageData(w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 9;
      }
      g.putImageData(img, 0, 0);
      return c;
    }

    resize(w, h) {
      if (!w || !h) return;
      const alreadySized =
        this.width === w &&
        this.height === h &&
        this.canvas.width === w &&
        this.canvas.height === h &&
        this.departureCanvas.width === w &&
        this.departureCanvas.height === h &&
        this.subjectCanvas.width === w &&
        this.subjectCanvas.height === h;
      if (alreadySized) return;

      this.width = w;
      this.height = h;
      this.canvas.width = w;
      this.canvas.height = h;
      this.departureCanvas.width = w;
      this.departureCanvas.height = h;
      this.subjectCanvas.width = w;
      this.subjectCanvas.height = h;
    }

    setModelStatus(status) {
      this.modelStatus = status;
      this.emitState(true);
    }

    setPower(powerId) {
      this.activePowerId = powerId || "none";
      this.chargingPowerId = null;
      this.holdStartMs = null;
      this.holdProgress = 0;
      this.requireRelease = false;
      if (this.activePowerId === "none" && this.mode === "vanished") {
        this.reappear();
      }
      this.emitState(true);
    }

    setDebugOverlay(enabled) {
      this.debugOverlay = Boolean(enabled);
    }

    startBackgroundCapture(countdownSec = 3) {
      if (this.mode === "vanishing" || this.mode === "reappearing") return;
      this.mode = "capturing";
      this.holdStartMs = null;
      this.holdProgress = 0;
      this.requireRelease = false;
      this.captureSamples = [];
      this.captureCountdownEndMs = performance.now() + countdownSec * 1000;
      this.emitState(true);
    }

    _resolveConcretePowerId(overrideId) {
      if (overrideId && NS.getPowerById(overrideId)) return overrideId;
      if (this.activePowerId !== "auto" && this.activePowerId !== "none" && NS.getPowerById(this.activePowerId)) {
        return this.activePowerId;
      }
      return this.lastTriggeredPowerId || "thanos-snap";
    }

    reappear(powerIdOverride = null) {
      if (this.mode !== "vanished" && this.mode !== "vanishing") return;
      const resolvedId = this._resolveConcretePowerId(powerIdOverride);
      this.currentEffectPowerId = resolvedId;
      this.lastTriggeredPowerId = resolvedId;

      this.mode = "reappearing";
      this.effectStartMs = performance.now();
      this.holdStartMs = null;
      this.holdProgress = 0;
      this.chargingPowerId = null;
      this.requireRelease = true;
      this.emitState(true);
    }

    triggerVanish(anchorOverride = null, powerIdOverride = null) {
      if (this.mode === "vanishing" || this.mode === "vanished") return;
      const resolvedId = this._resolveConcretePowerId(powerIdOverride);
      const power = NS.getPowerById(resolvedId);
      if (!power) return;

      this.currentEffectPowerId = resolvedId;
      this.lastTriggeredPowerId = resolvedId;
      this.lastAnchor = anchorOverride || this.lastAnchor || { x: 0.5, y: 0.45 };
      this._prepareDepartureSilhouette();

      this.mode = "vanishing";
      this.effectStartMs = performance.now();
      this.holdStartMs = null;
      this.holdProgress = 0;
      this.chargingPowerId = null;
      this.requireRelease = true;
      this.emitState(true);
    }

    _prepareDepartureSilhouette() {
      if (this.video.readyState < 2) return;
      if (this.video.videoWidth && this.video.videoHeight) {
        this.resize(this.video.videoWidth, this.video.videoHeight);
      }

      this.departureCtx.drawImage(this.video, 0, 0, this.width, this.height);

      if (!this.hasBackground || this.bgCanvas.width !== this.width || this.bgCanvas.height !== this.height) {
        this.subjectCtx.clearRect(0, 0, this.width, this.height);
        this.subjectCtx.drawImage(this.departureCanvas, 0, 0);
        return;
      }

      const liveData = this.departureCtx.getImageData(0, 0, this.width, this.height);
      const bgData = this.bgCtx.getImageData(0, 0, this.width, this.height);
      const out = this.subjectCtx.createImageData(this.width, this.height);

      const ld = liveData.data;
      const bd = bgData.data;
      const od = out.data;

      const lowThresh = 42;
      const highThresh = 96;
      const span = highThresh - lowThresh;

      for (let i = 0; i < ld.length; i += 4) {
        const diff =
          Math.abs(ld[i] - bd[i]) +
          Math.abs(ld[i + 1] - bd[i + 1]) +
          Math.abs(ld[i + 2] - bd[i + 2]);

        let alpha = 0;
        if (diff >= highThresh) alpha = 255;
        else if (diff > lowThresh) alpha = ((diff - lowThresh) / span) * 255;

        od[i] = ld[i];
        od[i + 1] = ld[i + 1];
        od[i + 2] = ld[i + 2];
        od[i + 3] = alpha | 0;
      }

      this.subjectCtx.putImageData(out, 0, 0);
    }

    /**
     * Handles gestures in BOTH "live" (to vanish) AND "vanished" (to reappear)!
     */
    handleTrackingResult(tracking) {
      this.lastTracking = tracking;

      if (this.activePowerId === "none" || (this.mode !== "live" && this.mode !== "vanished")) {
        this.holdStartMs = null;
        this.holdProgress = 0;
        this.chargingPowerId = null;
        return;
      }

      const debugCharge = tracking?.debug?.chargeProgress || 0;
      const isNeutral = !tracking?.gestureActive && debugCharge <= 0;

      // Require relaxing the hand once after a trigger so holding a fist doesn't bounce back
      if (this.requireRelease) {
        if (isNeutral) {
          this.requireRelease = false;
        } else {
          this.holdStartMs = null;
          this.holdProgress = 0;
          this.emitState(false);
          return;
        }
      }

      const power = tracking?.powerId ? NS.getPowerById(tracking.powerId) : null;
      const now = performance.now();

      const firePower = (p) => {
        if (this.mode === "live") {
          this.triggerVanish(tracking.anchor, p.id);
        } else if (this.mode === "vanished") {
          this.reappear(p.id);
        }
      };

      if (tracking && tracking.gestureActive && power) {
        if (tracking.anchor) this.lastAnchor = tracking.anchor;

        // Instant trigger (Thanos Snap release)
        if (!power.holdDurationMs || power.holdDurationMs <= 0) {
          this.holdProgress = 1;
          firePower(power);
          return;
        }

        // Timed hold trigger (Space Stone Fist 1s)
        if (this.chargingPowerId !== power.id) {
          this.chargingPowerId = power.id;
          this.holdStartMs = now;
        } else if (this.holdStartMs === null) {
          this.holdStartMs = now;
        }

        this.holdProgress = Math.min(1, (now - this.holdStartMs) / power.holdDurationMs);
        if (this.holdProgress >= 1) {
          firePower(power);
          return;
        }
      } else if (debugCharge > 0 && power) {
        // Pre-snap pinch charging ring
        if (tracking.anchor) this.lastAnchor = tracking.anchor;
        this.chargingPowerId = power.id;
        this.holdStartMs = null;
        this.holdProgress = debugCharge;
      } else {
        this.holdStartMs = null;
        this.holdProgress = Math.max(0, this.holdProgress - 0.18);
        if (this.holdProgress <= 0.01) {
          this.chargingPowerId = null;
        }
      }

      this.emitState(false);
    }

    start() {
      if (this._running) return;
      this._running = true;

      const tick = () => {
        if (!this._running) return;
        this._renderFrame();
        if (!document.hidden) {
          this._rafId = requestAnimationFrame(tick);
        }
      };

      this._bgTimerId = setInterval(() => {
        if (this._running && document.hidden) {
          this._renderFrame();
        }
      }, 33);

      this._onVisibility = () => {
        if (this._running && !document.hidden) {
          cancelAnimationFrame(this._rafId);
          this._rafId = requestAnimationFrame(tick);
        }
      };
      document.addEventListener("visibilitychange", this._onVisibility);

      this._rafId = requestAnimationFrame(tick);
    }

    stop() {
      this._running = false;
      cancelAnimationFrame(this._rafId);
      clearInterval(this._bgTimerId);
      if (this._onVisibility) {
        document.removeEventListener("visibilitychange", this._onVisibility);
      }
    }

    _withSceneTransform(drawFn) {
      const ctx = this.ctx;
      ctx.save();
      if (this.mirrorPreview) {
        ctx.translate(this.width, 0);
        ctx.scale(-1, 1);
      }
      drawFn();
      ctx.restore();
    }

    _drawCleanBackgroundRaw() {
      const ctx = this.ctx;
      if (this.hasBackground) {
        ctx.drawImage(this.bgCanvas, 0, 0, this.width, this.height);
        const ox = (Math.random() * this.grainCanvas.width) | 0;
        const oy = (Math.random() * this.grainCanvas.height) | 0;
        ctx.save();
        for (let x = -ox; x < this.width; x += this.grainCanvas.width) {
          for (let y = -oy; y < this.height; y += this.grainCanvas.height) {
            ctx.drawImage(this.grainCanvas, x, y);
          }
        }
        ctx.restore();
      } else {
        const grad = ctx.createLinearGradient(0, 0, this.width, this.height);
        grad.addColorStop(0, "#090d16");
        grad.addColorStop(1, "#111827");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }

    _drawNoBgNotice() {
      if (this.hasBackground) return;
      const ctx = this.ctx;
      ctx.save();
      ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
      ctx.font = `600 ${Math.round(this.height * 0.034)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("VANISHED — Capture Background (Option+B) for your empty room", this.width / 2, this.height / 2);
      ctx.restore();
    }

    _drawLiveVideoRaw() {
      if (this.video.readyState >= 2) {
        if (this.video.videoWidth && this.video.videoHeight) {
          this.resize(this.video.videoWidth, this.video.videoHeight);
        }
        this.ctx.drawImage(this.video, 0, 0, this.width, this.height);
      }
    }

    _processBackgroundCapture(now) {
      if (this.video.readyState >= 2 && this.video.videoWidth && this.video.videoHeight) {
        this.resize(this.video.videoWidth, this.video.videoHeight);
      }

      this._withSceneTransform(() => this._drawLiveVideoRaw());

      const remainingMs = this.captureCountdownEndMs - now;
      if (remainingMs > 0) {
        const secs = Math.ceil(remainingMs / 1000);
        const ctx = this.ctx;
        ctx.save();
        ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
        ctx.fillRect(0, 0, this.width, this.height);

        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.font = `700 ${Math.round(this.height * 0.042)}px system-ui, sans-serif`;
        ctx.fillText("STEP OUT OF FRAME — CAPTURING CLEAN BACKGROUND", this.width / 2, this.height * 0.4);

        ctx.fillStyle = "#38bdf8";
        ctx.font = `800 ${Math.round(this.height * 0.16)}px system-ui, sans-serif`;
        ctx.fillText(String(secs), this.width / 2, this.height * 0.6);
        ctx.restore();
        return;
      }

      if (this.video.readyState >= 2) {
        this.departureCtx.drawImage(this.video, 0, 0, this.width, this.height);
        this.captureSamples.push(this.departureCtx.getImageData(0, 0, this.width, this.height).data);
      }

      if (this.captureSamples.length >= this.captureSampleTarget) {
        this.bgCanvas.width = this.width;
        this.bgCanvas.height = this.height;
        const avg = this.bgCtx.createImageData(this.width, this.height);
        const out = avg.data;
        const count = this.captureSamples.length;

        for (let i = 0; i < out.length; i += 4) {
          let r = 0, g = 0, b = 0;
          for (let s = 0; s < count; s++) {
            const sample = this.captureSamples[s];
            r += sample[i];
            g += sample[i + 1];
            b += sample[i + 2];
          }
          out[i] = (r / count) | 0;
          out[i + 1] = (g / count) | 0;
          out[i + 2] = (b / count) | 0;
          out[i + 3] = 255;
        }

        this.bgCtx.putImageData(avg, 0, 0);
        this.hasBackground = true;

        const thumb = document.createElement("canvas");
        thumb.width = 320;
        thumb.height = 180;
        const tctx = thumb.getContext("2d");
        if (this.mirrorPreview) {
          tctx.translate(320, 0);
          tctx.scale(-1, 1);
        }
        tctx.drawImage(this.bgCanvas, 0, 0, 320, 180);
        this.bgThumbnail = thumb.toDataURL("image/jpeg", 0.8);

        this.captureSamples = [];
        this.mode = "live";
        this.emitState(true);
      }
    }

    _drawDebugLandmarksRaw() {
      if (!this.debugOverlay || !this.lastTracking) return;
      const ctx = this.ctx;
      const { hands, debug } = this.lastTracking;

      ctx.save();
      if (hands && hands.length) {
        for (const hand of hands) {
          for (let i = 0; i < hand.length; i++) {
            const pt = hand[i];
            const isKeyTip = i === 4 || i === 8 || i === 12;
            ctx.fillStyle = isKeyTip ? "#facc15" : "#38bdf8";
            ctx.beginPath();
            ctx.arc(pt.x * this.width, pt.y * this.height, isKeyTip ? 6 : 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      if (debug && debug.pinchPoint) {
        ctx.strokeStyle = debug.armed ? "#4ade80" : "#38bdf8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(debug.pinchPoint.x * this.width, debug.pinchPoint.y * this.height, 26, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawDebugBanner() {
      if (!this.debugOverlay || !this.lastTracking) return;
      const ctx = this.ctx;
      const { debug } = this.lastTracking;
      const base = (debug && debug.reason) || "Tracking active";
      const label =
        this.mode === "vanished"
          ? `VANISHED (Snap/Fist to return): ${base}`
          : `DEBUG: ${base}`;

      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
      ctx.fillRect(14, 14, Math.min(this.width - 28, 620), 38);
      ctx.fillStyle = debug && debug.armed ? "#4ade80" : "#facc15";
      ctx.font = "600 15px ui-monospace, SFMono-Regular, monospace";
      ctx.textAlign = "left";
      ctx.fillText(label, 24, 38);
      ctx.restore();
    }

    _renderFrame() {
      const now = performance.now();

      if (this.mode === "capturing") {
        this._processBackgroundCapture(now);
        return;
      }

      if (this.mode === "vanishing") {
        const power = NS.getPowerById(this.currentEffectPowerId) || NS.POWERS[0];
        const t = Math.min(1, (now - this.effectStartMs) / power.effectDurationMs);
        this._withSceneTransform(() => {
          power.renderExitEffect(this.ctx, {
            width: this.width,
            height: this.height,
            t,
            anchor: this.lastAnchor,
            subjectCanvas: this.subjectCanvas,
            bgCanvas: this.bgCanvas,
            drawCleanBg: () => this._drawCleanBackgroundRaw(),
          });
        });
        if (t >= 1) {
          this.mode = "vanished";
          this.emitState(true);
        }
        return;
      }

      if (this.mode === "vanished") {
        this._withSceneTransform(() => this._drawCleanBackgroundRaw());
        this._drawNoBgNotice();
        // On Practice Page debug mode only, show the banner so you can see reappear charging
        this._drawDebugBanner();
        return;
      }

      if (this.mode === "reappearing") {
        const power = NS.getPowerById(this.currentEffectPowerId) || NS.POWERS[0];
        const t = Math.min(1, (now - this.effectStartMs) / power.reappearDurationMs);
        this._withSceneTransform(() => {
          power.renderReappearEffect(this.ctx, {
            width: this.width,
            height: this.height,
            t,
            drawLiveVideo: () => this._drawLiveVideoRaw(),
            drawCleanBg: () => this._drawCleanBackgroundRaw(),
          });
        });
        if (t >= 1) {
          this.mode = "live";
          this.emitState(true);
        }
        return;
      }

      // Normal "live" mode
      const chargePower = NS.getPowerById(this.chargingPowerId);
      this._withSceneTransform(() => {
        this._drawLiveVideoRaw();
        if (chargePower && this.holdProgress > 0.05) {
          chargePower.renderChargeHint(this.ctx, this.width, this.height, this.holdProgress, this.lastAnchor);
        }
        this._drawDebugLandmarksRaw();
      });
      this._drawDebugBanner();
    }

    getStateSnapshot() {
      const baseReason = this.lastTracking?.debug?.reason || "";
      return {
        mode: this.mode,
        activePowerId: this.activePowerId,
        modelStatus: this.modelStatus,
        hasBackground: this.hasBackground,
        bgThumbnail: this.bgThumbnail,
        holdProgress: Number(this.holdProgress.toFixed(2)),
        debugReason:
          this.mode === "vanished"
            ? `VANISHED — ${baseReason || "Snap OR Clench fist (1s) to reappear"}`
            : baseReason,
      };
    }

    emitState(force = false) {
      const now = performance.now();
      if (!force && now - this._lastStateEmitMs < 120) return;
      this._lastStateEmitMs = now;
      this.onStateChange(this.getStateSnapshot());
    }
  }

  NS.VideoCompositor = VideoCompositor;
})();
