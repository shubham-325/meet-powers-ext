(() => {
  if (globalThis.__MEET_POWERS_UI__) return;
  globalThis.__MEET_POWERS_UI__ = true;

  const NS = globalThis.__MEET_POWERS__;
  const EXTENSION_ORIGIN = new URL(chrome.runtime.getURL("")).origin;
  const DEFAULT_POWER = NS.DEFAULT_POWER_ID || "auto";

  let panelOpen = false;
  let state = {
    mode: "live",
    activePowerId: DEFAULT_POWER,
    modelStatus: "loading",
    hasBackground: false,
    bgThumbnail: null,
    holdProgress: 0,
    cameraActive: false,
  };

  function sendCommand(detail) {
    window.dispatchEvent(new CustomEvent("meet-powers:command", { detail }));
  }

  function mountEngineBridge() {
    const iframe = document.createElement("iframe");
    iframe.src = chrome.runtime.getURL("src/engine/engine.html");
    iframe.setAttribute("aria-hidden", "true");
    Object.assign(iframe.style, {
      position: "fixed",
      bottom: "0",
      right: "0",
      width: "1px",
      height: "1px",
      opacity: "0",
      pointerEvents: "none",
      border: "0",
      zIndex: "-1",
    });

    iframe.addEventListener("load", () => {
      const channel = new MessageChannel();
      iframe.contentWindow.postMessage(
        { type: "INIT_ENGINE_PORT" },
        EXTENSION_ORIGIN,
        [channel.port1]
      );
      window.postMessage(
        { source: "meet-powers-bridge", type: "INIT_PORT" },
        window.location.origin,
        [channel.port2]
      );
    });

    (document.body || document.documentElement).appendChild(iframe);
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "className") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else {
        node.setAttribute(k, v);
      }
    }
    for (const child of children) {
      if (child != null) node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }

  const host = document.createElement("div");
  host.id = "meet-powers-root";
  Object.assign(host.style, {
    position: "fixed",
    bottom: "84px",
    right: "20px",
    zIndex: "2147483646",
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  });
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    * { box-sizing: border-box; }
    .wrap { position: relative; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
    .fab {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 10px 14px; border-radius: 999px; border: 1px solid rgba(148,163,184,0.28);
      background: rgba(15, 23, 42, 0.92); color: #f8fafc;
      font-size: 13px; font-weight: 600; cursor: pointer;
      box-shadow: 0 10px 30px rgba(0,0,0,0.4);
      backdrop-filter: blur(10px); transition: transform .15s ease, border-color .15s ease;
    }
    .fab:hover { transform: translateY(-1px); border-color: #38bdf8; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #94a3b8; }
    .dot.ready { background: #38bdf8; box-shadow: 0 0 8px #38bdf8; }
    .dot.vanished { background: #4ade80; box-shadow: 0 0 8px #4ade80; }
    .dot.error { background: #f87171; }
    .panel {
      width: 315px; padding: 14px; border-radius: 16px;
      background: rgba(15, 23, 42, 0.96); color: #f8fafc;
      border: 1px solid rgba(148,163,184,0.22);
      box-shadow: 0 18px 48px rgba(0,0,0,0.55);
      backdrop-filter: blur(14px);
      display: none; flex-direction: column; gap: 12px;
    }
    .panel.open { display: flex; }
    .head { display: flex; align-items: center; justify-content: space-between; }
    .title { font-size: 14px; font-weight: 700; letter-spacing: 0.01em; }
    .badge {
      font-size: 11px; padding: 3px 8px; border-radius: 999px;
      background: rgba(56,189,248,0.16); color: #7dd3fc; font-weight: 600;
    }
    .section-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; }
    .power-list { display: flex; flex-direction: column; gap: 6px; }
    .power-btn {
      display: flex; align-items: flex-start; gap: 10px; width: 100%;
      padding: 10px; border-radius: 12px; text-align: left; cursor: pointer;
      background: rgba(30, 41, 59, 0.72); color: #f1f5f9;
      border: 1px solid rgba(148,163,184,0.18); transition: border-color .15s, background .15s;
    }
    .power-btn:hover { background: rgba(30, 41, 59, 0.95); }
    .power-btn.active { border-color: #38bdf8; background: rgba(56, 189, 248, 0.14); }
    .power-icon { font-size: 18px; line-height: 1.2; }
    .power-name { font-size: 13px; font-weight: 600; }
    .power-hint { font-size: 11px; color: #94a3b8; margin-top: 2px; line-height: 1.35; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .btn {
      padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(148,163,184,0.22);
      background: rgba(30, 41, 59, 0.9); color: #f8fafc; font-size: 12px; font-weight: 600;
      cursor: pointer; transition: background .15s, border-color .15s;
    }
    .btn:hover { background: rgba(51, 65, 85, 0.95); border-color: rgba(148,163,184,0.45); }
    .btn.primary { background: #0284c7; border-color: #38bdf8; color: #ffffff; }
    .btn.primary:hover { background: #0369a1; }
    .btn.reappear { background: #15803d; border-color: #4ade80; }
    .btn.reappear:hover { background: #166534; }
    .bg-box {
      display: flex; align-items: center; gap: 10px; padding: 8px;
      border-radius: 10px; background: rgba(2, 6, 23, 0.55); border: 1px solid rgba(148,163,184,0.15);
    }
    .bg-thumb { width: 64px; height: 36px; border-radius: 6px; object-fit: cover; background: #0f172a; }
    .bg-meta { font-size: 11px; color: #cbd5e1; line-height: 1.35; }
    .shortcuts {
      font-size: 11px; color: #94a3b8; display: grid; grid-template-columns: auto 1fr;
      gap: 4px 10px; padding-top: 6px; border-top: 1px solid rgba(148,163,184,0.14);
    }
    kbd {
      font-family: ui-monospace, monospace; font-size: 10px; padding: 1px 5px;
      border-radius: 4px; background: rgba(148,163,184,0.16); color: #e2e8f0;
    }
    .footer-link {
      font-size: 12px; color: #7dd3fc; text-decoration: none; text-align: center;
      padding: 6px; border-radius: 8px; background: rgba(56,189,248,0.1); cursor: pointer; border: 0;
    }
    .footer-link:hover { background: rgba(56,189,248,0.2); }
  `;

  const dotEl = el("span", { className: "dot" });
  const fabLabelEl = el("span", { text: "Powers" });
  const fabBtn = el("button", {
    className: "fab",
    title: "Meet Powers (Option+P)",
    onClick: () => togglePanel(),
  }, [dotEl, fabLabelEl]);

  const statusBadgeEl = el("span", { className: "badge", text: "Loading AI..." });
  const powerListEl = el("div", { className: "power-list" });
  const bgThumbEl = el("img", { className: "bg-thumb", alt: "Background preview" });
  const bgMetaEl = el("div", { className: "bg-meta", text: "No clean background captured yet." });

  const captureBtn = el("button", {
    className: "btn primary",
    text: "Capture BG (⌥B)",
    onClick: () => sendCommand({ action: "capture-bg", seconds: 3 }),
  });

  const actionBtn = el("button", {
    className: "btn",
    text: "Test Vanish (⌥T)",
    onClick: () => {
      if (state.mode === "vanished") sendCommand({ action: "reappear" });
      else sendCommand({ action: "manual-trigger" });
    },
  });

  const practiceBtn = el("button", {
    className: "footer-link",
    text: "Open Practice & Calibration Page ↗",
    onClick: () => window.open(chrome.runtime.getURL("src/practice/practice.html"), "_blank"),
  });

  const shortcutsEl = el("div", { className: "shortcuts" }, [
    el("kbd", { text: "⌥+P" }), el("span", { text: "Toggle panel" }),
    el("kbd", { text: "⌥+B" }), el("span", { text: "Capture background (3s)" }),
    el("kbd", { text: "⌥+R" }), el("span", { text: "Reappear" }),
    el("kbd", { text: "⌥+A" }), el("span", { text: "Auto (Snap + Fist)" }),
  ]);

  const panelEl = el("div", { className: "panel" }, [
    el("div", { className: "head" }, [
      el("span", { className: "title", text: "Meet Powers" }),
      statusBadgeEl,
    ]),
    el("div", { className: "section-label", text: "Gesture Mode" }),
    powerListEl,
    el("div", { className: "section-label", text: "Clean Vanish Background" }),
    el("div", { className: "bg-box" }, [bgThumbEl, bgMetaEl]),
    el("div", { className: "row" }, [captureBtn, actionBtn]),
    practiceBtn,
    shortcutsEl,
  ]);

  const wrap = el("div", { className: "wrap" }, [panelEl, fabBtn]);
  shadow.append(style, wrap);

  function togglePanel(force) {
    panelOpen = typeof force === "boolean" ? force : !panelOpen;
    panelEl.classList.toggle("open", panelOpen);
  }

  function selectPower(powerId) {
    chrome.storage?.local?.set({ activePowerId: powerId });
    sendCommand({ action: "select-power", powerId });
  }

  function renderUI() {
    dotEl.className = "dot";
    if (state.mode === "vanished") {
      dotEl.classList.add("vanished");
      fabLabelEl.textContent = "Vanished (Snap/Fist)";
      statusBadgeEl.textContent = "Vanished";
    } else if (state.modelStatus === "error") {
      dotEl.classList.add("error");
      fabLabelEl.textContent = "AI Error";
      statusBadgeEl.textContent = "Model Error";
    } else if (state.modelStatus === "ready") {
      dotEl.classList.add("ready");
      if (state.activePowerId === "auto") {
        fabLabelEl.textContent = "✨ Auto Powers";
      } else {
        const activePower = NS.getPowerById(state.activePowerId);
        fabLabelEl.textContent = activePower ? `${activePower.icon} ${activePower.shortName}` : "Powers: Off";
      }
      statusBadgeEl.textContent = state.cameraActive ? "Local AI Ready" : "Waiting for Cam";
    } else {
      fabLabelEl.textContent = "Loading AI...";
      statusBadgeEl.textContent = "Loading AI...";
    }

    powerListEl.textContent = "";

    // Auto mode (default)
    powerListEl.appendChild(
      el("button", {
        className: `power-btn${state.activePowerId === "auto" ? " active" : ""}`,
        onClick: () => selectPower("auto"),
      }, [
        el("span", { className: "power-icon", text: "✨" }),
        el("div", {}, [
          el("div", { className: "power-name", text: "Auto — Snap + Portal (⌥A)" }),
          el("div", { className: "power-hint", text: "Snap OR Clench fist (1s) to vanish & reappear" }),
        ]),
      ])
    );

    for (const p of NS.POWERS) {
      const isSelected = state.activePowerId === p.id;
      powerListEl.appendChild(
        el("button", {
          className: `power-btn${isSelected ? " active" : ""}`,
          onClick: () => selectPower(p.id),
        }, [
          el("span", { className: "power-icon", text: p.icon }),
          el("div", {}, [
            el("div", { className: "power-name", text: `${p.name} Only (⌥${p.shortcut})` }),
            el("div", { className: "power-hint", text: p.gestureHint }),
          ]),
        ])
      );
    }

    powerListEl.appendChild(
      el("button", {
        className: `power-btn${state.activePowerId === "none" ? " active" : ""}`,
        onClick: () => selectPower("none"),
      }, [
        el("span", { className: "power-icon", text: "○" }),
        el("div", {}, [
          el("div", { className: "power-name", text: "Off — Normal Camera (⌥0)" }),
          el("div", { className: "power-hint", text: "Pause gesture tracking" }),
        ]),
      ])
    );

    if (state.hasBackground && state.bgThumbnail) {
      bgThumbEl.src = state.bgThumbnail;
      bgThumbEl.style.display = "block";
      bgMetaEl.textContent = "Clean room captured. Ready to vanish.";
    } else {
      bgThumbEl.style.display = "none";
      bgMetaEl.textContent = "Step out of frame and click Capture BG for a clean vanish.";
    }

    if (state.mode === "vanished") {
      actionBtn.className = "btn reappear";
      actionBtn.textContent = "Reappear (⌥R)";
    } else {
      actionBtn.className = "btn";
      actionBtn.textContent = "Test Vanish (⌥T)";
    }
  }

  window.addEventListener("meet-powers:state", (event) => {
    state = { ...state, ...(event.detail || {}) };
    renderUI();
  });

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
  }

  window.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || isTypingTarget(e.target)) return;

    if (e.code === "KeyP") {
      e.preventDefault();
      togglePanel();
    } else if (e.code === "KeyB") {
      e.preventDefault();
      sendCommand({ action: "capture-bg", seconds: 3 });
    } else if (e.code === "KeyR") {
      e.preventDefault();
      sendCommand({ action: "reappear" });
    } else if (e.code === "KeyT") {
      e.preventDefault();
      sendCommand({ action: "manual-trigger" });
    } else if (e.code === "KeyA") {
      e.preventDefault();
      selectPower("auto");
    } else if (e.code === "Digit0") {
      e.preventDefault();
      selectPower("none");
    } else if (e.code === "Digit1") {
      e.preventDefault();
      selectPower("thanos-snap");
    } else if (e.code === "Digit2") {
      e.preventDefault();
      selectPower("space-portal");
    }
  });

  (document.body || document.documentElement).appendChild(host);
  mountEngineBridge();
  renderUI();

  chrome.storage?.local?.get(["activePowerId"], (res) => {
    const saved = res && res.activePowerId;
    const valid =
      saved === "auto" || saved === "none" || NS.POWERS.some((p) => p.id === saved);
    sendCommand({ action: "select-power", powerId: valid ? saved : DEFAULT_POWER });
    sendCommand({ action: "request-state" });
  });
})();
