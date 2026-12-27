(() => {
  const NS = (globalThis.__MEET_POWERS__ = globalThis.__MEET_POWERS__ || {});

  function dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function midpoint(a, b) {
    return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInCubic(t) {
    return t * t * t;
  }

  function seeded(i) {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  const STONE_COLORS = [
    "#3b82f6", // Space (Blue)
    "#facc15", // Mind (Yellow)
    "#ef4444", // Reality (Red)
    "#a855f7", // Power (Purple)
    "#22c55e", // Time (Green)
    "#f97316", // Soul (Orange)
  ];

  // =========================================================================
  // POWER 1: THANOS SNAP (Pinch thumb + middle finger -> Snap apart -> Dust)
  // =========================================================================
  let armedSinceMs = null;
  let lastPinchMs = 0;
  let minPinchDist = 999;
  let lastPinchAnchor = null;

  let dustSim = null;
  let lastDustT = 2;

  function buildDustSimulation(subjectCanvas, width, height) {
    const workCanvas = document.createElement("canvas");
    workCanvas.width = width;
    workCanvas.height = height;
    const workCtx = workCanvas.getContext("2d");
    if (subjectCanvas) {
      workCtx.drawImage(subjectCanvas, 0, 0, width, height);
    }

    const gridW = 144;
    const gridH = Math.max(45, Math.round((gridW * height) / width));
    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = gridW;
    sampleCanvas.height = gridH;
    const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
    if (subjectCanvas) {
      sampleCtx.drawImage(subjectCanvas, 0, 0, gridW, gridH);
    }

    const data = sampleCtx.getImageData(0, 0, gridW, gridH).data;
    const cellW = width / gridW;
    const cellH = height / gridH;
    const particles = [];

    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const idx = (gy * gridW + gx) * 4;
        if (data[idx + 3] < 85) continue;

        const n1 = seeded(gx * 31 + gy * 97 + 1);
        const n2 = seeded(gx * 53 + gy * 17 + 7);
        const n3 = seeded(gx * 19 + gy * 71 + 13);

        const normX = gx / gridW;
        const normY = gy / gridH;
        const wave = (1 - normX) * 0.55 + normY * 0.22 + (n1 - 0.5) * 0.34;
        const start = 0.08 + clamp(wave, 0, 1) * 0.54;

        const lum = Math.round(data[idx] * 0.3 + data[idx + 1] * 0.59 + data[idx + 2] * 0.11);
        particles.push({
          x: (gx + 0.5) * cellW,
          y: (gy + 0.5) * cellH,
          r: data[idx],
          g: data[idx + 1],
          b: data[idx + 2],
          ashR: Math.round(lum * 0.45 + 34),
          ashG: Math.round(lum * 0.42 + 30),
          ashB: Math.round(lum * 0.38 + 26),
          start,
          detached: false,
          vx: 0.28 + n2 * 0.65,
          vy: -0.22 - n3 * 0.38,
          size: Math.max(2.2, cellW * (0.45 + n1 * 0.65)),
          seed: n1,
        });
      }
    }

    return { workCanvas, workCtx, cellW, cellH, particles };
  }

  const thanosSnap = {
    id: "thanos-snap",
    name: "Thanos Snap",
    shortName: "Snap",
    icon: "🫰",
    accent: "#facc15",
    shortcut: "1",
    gestureHint: "Pinch thumb + middle finger to arm, then SNAP apart",
    holdDurationMs: 0,
    effectDurationMs: 1650,
    reappearDurationMs: 550,

    detectGesture(handLandmarksList) {
      const now = performance.now();

      if (!handLandmarksList || handLandmarksList.length === 0) {
        if (now - lastPinchMs > 800) {
          armedSinceMs = null;
          minPinchDist = 999;
        }
        return {
          active: false,
          anchor: lastPinchAnchor,
          debug: {
            chargeProgress: 0,
            reason: "Show your hand & pinch thumb + middle finger",
          },
        };
      }

      let bestDebug = {
        chargeProgress: 0,
        reason: "Pinch thumb + middle finger (index up) to charge",
      };

      for (const hand of handLandmarksList) {
        if (!hand || hand.length < 21) continue;

        const wrist = hand[0];
        const thumbTip = hand[4];
        const indexPip = hand[6], indexTip = hand[8];
        const midMcp = hand[9], midPip = hand[10], midTip = hand[12];

        const palmLen = Math.max(dist2D(wrist, midMcp), 0.03);
        const thumbMidDist = dist2D(thumbTip, midTip) / palmLen;
        const thumbIdxDist = dist2D(thumbTip, indexTip) / palmLen;
        const indexExtended = dist2D(wrist, indexTip) > dist2D(wrist, indexPip) * 1.02;
        const middleCurledDown = dist2D(wrist, midTip) < dist2D(wrist, midPip) * 1.15;

        const pinchPoint = midpoint(thumbTip, midTip);

        // Stage 1: Pinching thumb + middle finger together
        const isPinching = thumbMidDist < 0.42 && thumbIdxDist > 0.28 && indexExtended;

        if (isPinching) {
          if (armedSinceMs === null) {
            armedSinceMs = now;
            minPinchDist = thumbMidDist;
          } else {
            minPinchDist = Math.min(minPinchDist, thumbMidDist);
          }
          lastPinchMs = now;
          lastPinchAnchor = pinchPoint;

          const charge = clamp((now - armedSinceMs) / 240, 0, 1);
          return {
            active: false,
            anchor: pinchPoint,
            debug: {
              pinchPoint,
              chargeProgress: charge,
              armed: charge >= 1,
              reason:
                charge >= 1
                  ? "GAUNTLET ARMED! Now SNAP your fingers apart!"
                  : "Charging Gauntlet... hold pinch",
            },
          };
        }

        // Stage 2: Was armed and just snapped fingers apart
        const wasArmed = armedSinceMs !== null && now - armedSinceMs >= 220;
        const withinSnapWindow = now - lastPinchMs <= 800;
        const separated = thumbMidDist > 0.44 || (thumbMidDist - minPinchDist > 0.16);

        if (wasArmed && withinSnapWindow && (separated || middleCurledDown)) {
          const snapOrigin = lastPinchAnchor || pinchPoint;
          armedSinceMs = null;
          lastPinchMs = 0;
          minPinchDist = 999;
          return {
            active: true,
            anchor: snapOrigin,
            debug: {
              pinchPoint: snapOrigin,
              chargeProgress: 1,
              armed: true,
              reason: "SNAP!",
            },
          };
        }

        bestDebug = {
          pinchPoint,
          chargeProgress: wasArmed && withinSnapWindow ? 1 : 0,
          armed: wasArmed && withinSnapWindow,
          reason:
            wasArmed && withinSnapWindow
              ? "GAUNTLET ARMED! Snap fingers apart!"
              : "Pinch thumb + middle finger (index up) to charge",
        };
      }

      if (now - lastPinchMs > 800) {
        armedSinceMs = null;
        minPinchDist = 999;
      }

      return { active: false, anchor: lastPinchAnchor, debug: bestDebug };
    },

    renderChargeHint(ctx, width, height, progress, anchor) {
      if (progress <= 0.05) return;
      const ax = (anchor ? anchor.x : 0.5) * width;
      const ay = (anchor ? anchor.y : 0.45) * height;
      const baseR = Math.min(width, height) * 0.065;
      const spin = performance.now() * 0.005;

      ctx.save();
      ctx.translate(ax, ay);

      const grad = ctx.createRadialGradient(0, 0, baseR * 0.15, 0, 0, baseR * 1.7);
      grad.addColorStop(0, `rgba(254, 249, 195, ${0.42 * progress})`);
      grad.addColorStop(0.55, `rgba(250, 204, 21, ${0.22 * progress})`);
      grad.addColorStop(1, "rgba(250, 204, 21, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.7, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = Math.max(3, width * 0.0035);
      ctx.strokeStyle = progress >= 1 ? "#fef08a" : "#facc15";
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(0, 0, baseR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();

      const litCount = Math.ceil(progress * 6);
      for (let i = 0; i < litCount; i++) {
        const angle = spin + (i / 6) * Math.PI * 2;
        ctx.fillStyle = STONE_COLORS[i];
        ctx.shadowColor = STONE_COLORS[i];
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(
          Math.cos(angle) * baseR,
          Math.sin(angle) * baseR,
          Math.max(3.5, width * 0.0045),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    },

    renderExitEffect(ctx, { width, height, t, anchor, subjectCanvas, drawCleanBg }) {
      if (!dustSim || t < lastDustT) {
        dustSim = buildDustSimulation(subjectCanvas, width, height);
      }
      lastDustT = t;

      drawCleanBg();

      const { workCanvas, workCtx, cellW, cellH, particles } = dustSim;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!p.detached && t >= p.start) {
          p.detached = true;
          workCtx.clearRect(p.x - cellW * 0.65, p.y - cellH * 0.65, cellW * 1.35, cellH * 1.35);
        }
      }

      if (t < 0.72) {
        ctx.drawImage(workCanvas, 0, 0, width, height);
      }

      ctx.save();
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!p.detached) continue;

        const life = Math.max(0.18, 1 - p.start);
        const age = (t - p.start) / life;
        if (age >= 1) continue;

        const drift = age * age;
        const px = p.x + p.vx * drift * width * 0.48;
        const py = p.y + p.vy * age * height * 0.24 + Math.sin(age * 11 + p.seed * 12) * 10 * age;
        const alpha = Math.max(0, (1 - age) * (1 - age * 0.6));

        if (age < 0.12) {
          ctx.fillStyle = `rgba(251, 191, 36, ${alpha * 0.9})`;
        } else {
          const ashMix = clamp((age - 0.12) / 0.25, 0, 1);
          const cr = Math.round(p.r * (1 - ashMix) + p.ashR * ashMix);
          const cg = Math.round(p.g * (1 - ashMix) + p.ashG * ashMix);
          const cb = Math.round(p.b * (1 - ashMix) + p.ashB * ashMix);
          ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
        }

        const sz = p.size * (1 - age * 0.45);
        ctx.fillRect(px, py, sz, sz * 0.75);
      }
      ctx.restore();

      if (t < 0.28) {
        const p = t / 0.28;
        const ax = (anchor ? anchor.x : 0.5) * width;
        const ay = (anchor ? anchor.y : 0.45) * height;
        const flashAlpha = (1 - p) * 0.65;

        ctx.save();
        ctx.globalCompositeOperation = "lighter";

        if (p < 0.35) {
          ctx.fillStyle = `rgba(254, 243, 199, ${(1 - p / 0.35) * 0.45})`;
          ctx.fillRect(0, 0, width, height);
        }

        const ringR = Math.min(width, height) * (0.04 + p * 0.55);
        ctx.strokeStyle = `rgba(253, 224, 71, ${flashAlpha})`;
        ctx.lineWidth = Math.max(2, 10 * (1 - p));
        ctx.shadowColor = "#f59e0b";
        ctx.shadowBlur = 24;
        ctx.beginPath();
        ctx.arc(ax, ay, ringR, 0, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < 6; i++) {
          const angle = (i / 6) * Math.PI * 2 + 0.4;
          ctx.fillStyle = STONE_COLORS[i];
          ctx.globalAlpha = 1 - p;
          ctx.beginPath();
          ctx.arc(
            ax + Math.cos(angle) * ringR * 0.9,
            ay + Math.sin(angle) * ringR * 0.9,
            6 * (1 - p * 0.5),
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      }
    },

    renderReappearEffect(ctx, { width, height, t, drawLiveVideo, drawCleanBg }) {
      drawCleanBg();
      ctx.save();
      ctx.globalAlpha = clamp(t * 1.25, 0, 1);
      drawLiveVideo();
      ctx.restore();

      const flash = Math.sin(t * Math.PI) * 0.48;
      if (flash > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const r = Math.min(width, height) * (0.65 * (1 - t) + 0.05);
        ctx.strokeStyle = `rgba(250, 204, 21, ${flash})`;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(254, 240, 138, ${flash * 0.45})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    },
  };

  // =========================================================================
  // POWER 2: SPACE STONE PORTAL (Clench Fist for 1 sec -> Blue Thanos Portal)
  // =========================================================================
  function drawSpacePortal(ctx, cx, cy, rx, ry, intensity, time) {
    if (rx <= 2 || ry <= 2 || intensity <= 0.01) return;

    const traceRiftPath = (scaleX, scaleY, wobbleAmp, phaseOffset) => {
      const steps = 44;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const wobble =
          1 +
          Math.sin(ang * 5 + time * 6 + phaseOffset) * wobbleAmp +
          Math.cos(ang * 9 - time * 9 + phaseOffset) * (wobbleAmp * 0.55);
        const px = cx + Math.cos(ang) * rx * scaleX * wobble;
        const py = cy + Math.sin(ang) * ry * scaleY * wobble;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };

    ctx.save();

    const aura = ctx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.35, cx, cy, Math.max(rx, ry) * 1.45);
    aura.addColorStop(0, `rgba(14, 165, 233, ${0.42 * intensity})`);
    aura.addColorStop(0.55, `rgba(37, 99, 235, ${0.28 * intensity})`);
    aura.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = aura;
    ctx.fillRect(cx - rx * 1.8, cy - ry * 1.8, rx * 3.6, ry * 3.6);

    traceRiftPath(1.0, 1.0, 0.08, 0);
    const voidGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
    voidGrad.addColorStop(0, `rgba(2, 6, 23, ${0.96 * intensity})`);
    voidGrad.addColorStop(0.55, `rgba(12, 30, 82, ${0.92 * intensity})`);
    voidGrad.addColorStop(0.84, `rgba(29, 78, 216, ${0.85 * intensity})`);
    voidGrad.addColorStop(1, `rgba(125, 211, 252, ${0.95 * intensity})`);
    ctx.fillStyle = voidGrad;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.globalCompositeOperation = "lighter";
    for (let s = 0; s < 5; s++) {
      const spin = time * (1.8 + s * 0.45) * (s % 2 === 0 ? 1 : -1) + s * 1.3;
      const sx = cx + Math.cos(spin) * rx * 0.3;
      const sy = cy + Math.sin(spin) * ry * 0.3;
      const swirlR = Math.max(rx, ry) * (0.42 + s * 0.12);
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, swirlR);
      sg.addColorStop(0, `rgba(125, 211, 252, ${0.24 * intensity})`);
      sg.addColorStop(0.5, `rgba(37, 99, 235, ${0.14 * intensity})`);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, swirlR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.globalCompositeOperation = "lighter";

    traceRiftPath(1.03, 1.03, 0.11, 1.4);
    ctx.strokeStyle = `rgba(37, 99, 235, ${0.85 * intensity})`;
    ctx.lineWidth = Math.max(6, rx * 0.09);
    ctx.shadowColor = "#2563eb";
    ctx.shadowBlur = 28;
    ctx.stroke();

    traceRiftPath(1.0, 1.0, 0.08, 0);
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.95 * intensity})`;
    ctx.lineWidth = Math.max(3, rx * 0.045);
    ctx.shadowColor = "#38bdf8";
    ctx.shadowBlur = 18;
    ctx.stroke();

    traceRiftPath(0.98, 0.98, 0.055, 2.7);
    ctx.strokeStyle = `rgba(224, 242, 254, ${0.9 * intensity})`;
    ctx.lineWidth = Math.max(1.5, rx * 0.018);
    ctx.shadowBlur = 10;
    ctx.stroke();

    for (let i = 0; i < 28; i++) {
      const r1 = seeded(i + 11);
      const r2 = seeded(i + 47);
      const ang = r1 * Math.PI * 2 + time * (0.7 + r2 * 1.1);
      const distMult = 0.88 + r2 * 0.36;
      const ex = cx + Math.cos(ang) * rx * distMult;
      const ey = cy + Math.sin(ang) * ry * distMult;
      const emberAlpha = intensity * (0.4 + r1 * 0.6);

      ctx.fillStyle = i % 3 === 0
        ? `rgba(224, 242, 254, ${emberAlpha})`
        : `rgba(56, 189, 248, ${emberAlpha})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.5 + r2 * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  const spacePortal = {
    id: "space-portal",
    name: "Space Stone Portal",
    shortName: "Portal",
    icon: "🌀",
    accent: "#38bdf8",
    shortcut: "2",
    gestureHint: "Clench a FIST and hold for 1 second to open the blue portal",
    holdDurationMs: 1000,
    effectDurationMs: 1350,
    reappearDurationMs: 750,

    detectGesture(handLandmarksList) {
      if (!handLandmarksList || handLandmarksList.length === 0) {
        return {
          active: false,
          anchor: null,
          debug: { reason: "Show your hand & clench a fist for 1s" },
        };
      }

      let bestDebug = { reason: "Clench all fingers into a tight fist" };

      for (const hand of handLandmarksList) {
        if (!hand || hand.length < 21) continue;

        const wrist = hand[0];
        const thumbTip = hand[4];
        const idxMcp = hand[5], idxPip = hand[6], idxTip = hand[8];
        const midMcp = hand[9], midPip = hand[10], midTip = hand[12];
        const rngMcp = hand[13], rngPip = hand[14], rngTip = hand[16];
        const pnkMcp = hand[17], pnkPip = hand[18], pnkTip = hand[20];

        const palmLen = Math.max(dist2D(wrist, midMcp), 0.03);
        const fistCenter = midpoint(wrist, midMcp);

        const isCurled = (mcp, pip, tip) =>
          dist2D(wrist, tip) < dist2D(wrist, pip) * 1.12 ||
          dist2D(mcp, tip) < palmLen * 0.68;

        const idxCurled = isCurled(idxMcp, idxPip, idxTip);
        const midCurled = isCurled(midMcp, midPip, midTip);
        const rngCurled = isCurled(rngMcp, rngPip, rngTip);
        const pnkCurled = isCurled(pnkMcp, pnkPip, pnkTip);

        const curledCount = [idxCurled, midCurled, rngCurled, pnkCurled].filter(Boolean).length;
        const thumbTucked =
          dist2D(thumbTip, idxPip) < palmLen * 1.05 ||
          dist2D(thumbTip, midPip) < palmLen * 1.05 ||
          dist2D(thumbTip, idxMcp) < palmLen * 0.95;

        const isFist = curledCount === 4 && thumbTucked;

        bestDebug = {
          pinchPoint: fistCenter,
          armed: isFist,
          reason: isFist
            ? "SPACE STONE CHARGING... Keep fist clenched!"
            : `Clench fist tightly (${curledCount}/4 fingers curled)`,
        };

        if (isFist) {
          return {
            active: true,
            anchor: fistCenter,
            debug: bestDebug,
          };
        }
      }

      return { active: false, anchor: null, debug: bestDebug };
    },

    renderChargeHint(ctx, width, height, progress, anchor) {
      if (progress <= 0.05) return;
      const ax = (anchor ? anchor.x : 0.5) * width;
      const ay = (anchor ? anchor.y : 0.55) * height;
      const baseR = Math.min(width, height) * 0.08;
      const time = performance.now() * 0.004;

      if (progress > 0.45) {
        const p = (progress - 0.45) / 0.55;
        drawSpacePortal(
          ctx,
          width * 0.5,
          height * 0.52,
          width * 0.14 * p,
          height * 0.34 * p,
          p * 0.55,
          time
        );
      }

      ctx.save();
      ctx.translate(ax, ay);

      const grad = ctx.createRadialGradient(0, 0, baseR * 0.1, 0, 0, baseR * 1.9);
      grad.addColorStop(0, `rgba(224, 242, 254, ${0.55 * progress})`);
      grad.addColorStop(0.4, `rgba(56, 189, 248, ${0.35 * progress})`);
      grad.addColorStop(0.75, `rgba(37, 99, 235, ${0.2 * progress})`);
      grad.addColorStop(1, "rgba(37, 99, 235, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = Math.max(3, width * 0.004);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.3)";
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#e0f2fe";
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(0, 0, baseR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();

      ctx.strokeStyle = `rgba(186, 230, 253, ${0.85 * progress})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a1 = time * 2.5 + (i * Math.PI) / 2;
        const a2 = a1 + 0.7;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a1) * baseR * 0.7, Math.sin(a1) * baseR * 0.7);
        ctx.lineTo(
          Math.cos((a1 + a2) / 2) * baseR * (1.15 + Math.sin(time * 9 + i) * 0.2),
          Math.sin((a1 + a2) / 2) * baseR * (1.15 + Math.cos(time * 9 + i) * 0.2)
        );
        ctx.lineTo(Math.cos(a2) * baseR * 0.85, Math.sin(a2) * baseR * 0.85);
        ctx.stroke();
      }
      ctx.restore();
    },

    renderExitEffect(ctx, { width, height, t, subjectCanvas, drawCleanBg }) {
      drawCleanBg();

      const cx = width * 0.5;
      const cy = height * 0.54;
      const maxRx = width * 0.31;
      const maxRy = height * 0.48;
      const time = t * 9.5;

      let portalScale = 1;
      let portalIntensity = 1;
      if (t < 0.26) {
        portalScale = easeOutCubic(t / 0.26);
        portalIntensity = clamp(t / 0.16, 0, 1);
      } else if (t > 0.76) {
        const closeP = (t - 0.76) / 0.24;
        portalScale = Math.max(0, 1 - easeInCubic(closeP));
        portalIntensity = Math.max(0, 1 - closeP * 0.8);
      }

      const rx = maxRx * portalScale;
      const ry = maxRy * portalScale;

      drawSpacePortal(ctx, cx, cy, rx, ry, portalIntensity, time);

      if (subjectCanvas && t < 0.75) {
        const absorbP = t < 0.22 ? 0 : clamp((t - 0.22) / 0.53, 0, 1);
        const pull = easeInCubic(absorbP);
        const bodyScale = 1 - pull * 0.52;
        const bodyAlpha = 1 - Math.pow(absorbP, 1.5);

        ctx.save();
        if (absorbP > 0.18 && rx > 8 && ry > 8) {
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx * 1.05, ry * 1.05, 0, 0, Math.PI * 2);
          ctx.clip();
        }

        ctx.translate(cx, cy);
        ctx.scale(bodyScale, bodyScale);
        ctx.translate(-cx, -cy);
        ctx.globalAlpha = Math.max(0, bodyAlpha);
        ctx.drawImage(subjectCanvas, 0, 0, width, height);

        if (absorbP > 0.05) {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = Math.sin(absorbP * Math.PI) * 0.65;
          ctx.fillStyle = "#38bdf8";
          ctx.fillRect(0, 0, width, height);
        }
        ctx.restore();
      }

      if (t > 0.78) {
        const p = (t - 0.78) / 0.22;
        const flash = Math.sin(p * Math.PI);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const r = Math.min(width, height) * (0.28 * (1 - p) + 0.02);
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, `rgba(255, 255, 255, ${flash * 0.95})`);
        grad.addColorStop(0.4, `rgba(56, 189, 248, ${flash * 0.7})`);
        grad.addColorStop(1, "rgba(37, 99, 235, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    },

    renderReappearEffect(ctx, { width, height, t, drawLiveVideo, drawCleanBg }) {
      drawCleanBg();

      const cx = width * 0.5;
      const cy = height * 0.54;
      const portalCurve = Math.sin(t * Math.PI);
      const rx = width * 0.34 * portalCurve;
      const ry = height * 0.5 * portalCurve;

      drawSpacePortal(ctx, cx, cy, rx, ry, portalCurve, t * 8);

      const fade = clamp((t - 0.15) / 0.65, 0, 1);
      if (fade > 0) {
        ctx.save();
        ctx.globalAlpha = fade;
        drawLiveVideo();
        ctx.restore();
      }

      const glow = Math.sin(t * Math.PI) * 0.38;
      if (glow > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(56, 189, 248, ${glow})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    },
  };

  const REGISTRY = [thanosSnap, spacePortal];

  NS.POWERS = REGISTRY;
  NS.AUTO_POWER_ID = "auto";
  NS.DEFAULT_POWER_ID = "auto";
  NS.getPowerById = (id) => REGISTRY.find((p) => p.id === id) || null;

  /**
   * Detects either a single selected power OR ALL powers simultaneously in "auto" mode.
   */
  NS.detectForMode = (activePowerId, hands, faces) => {
    if (!activePowerId || activePowerId === "none") {
      return {
        powerId: null,
        active: false,
        anchor: null,
        debug: { chargeProgress: 0, reason: "Powers paused (Off)" },
      };
    }

    if (activePowerId !== "auto") {
      const p = NS.getPowerById(activePowerId);
      if (!p) {
        return { powerId: null, active: false, anchor: null, debug: { reason: "No power" } };
      }
      const det = p.detectGesture(hands, faces);
      return { powerId: p.id, ...det };
    }

    // AUTO MODE: Run Snap & Space Portal simultaneously!
    const snapDet = thanosSnap.detectGesture(hands, faces);
    const portalDet = spacePortal.detectGesture(hands, faces);

    // 1. Instant Snap release takes highest priority
    if (snapDet.active) {
      return { powerId: thanosSnap.id, ...snapDet };
    }

    // 2. Active clenched fist for Space Stone Portal
    if (portalDet.active) {
      return { powerId: spacePortal.id, ...portalDet };
    }

    // 3. Actively pinching/arming the Thanos Snap
    if (snapDet.debug && snapDet.debug.chargeProgress > 0) {
      return { powerId: thanosSnap.id, ...snapDet };
    }

    // 4. Idle in Auto Mode
    return {
      powerId: null,
      active: false,
      anchor: null,
      debug: {
        chargeProgress: 0,
        reason: "Auto Ready — Snap fingers OR Clench fist (1s)",
      },
    };
  };
})();
