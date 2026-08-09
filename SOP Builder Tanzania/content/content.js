(function () {
  if (window.__sopBuilderInjected) return;
  window.__sopBuilderInjected = true;

  let isRecording = false;
  let isPaused = false;
  let currentStepCount = 0;
  let timerInterval = null;
  let startTime = null;
  let shadowRoot = null;
  let hostElement = null;

  // Listen for messages from background script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "STATE_CHANGED") {
      updateRecordingState(message.state);
    } else if (message.type === "STEP_ADDED") {
      currentStepCount = message.stepCount;
      updateWidgetUI();
      showClickFeedback(message.lastClick);
    }
  });

  // Initialize state on script injection
  chrome.runtime.sendMessage({ type: "GET_RECORDING_STATE" }, (response) => {
    if (chrome.runtime.lastError) return;
    if (response && response.state) {
      updateRecordingState(response.state);
    }
  });

  function updateRecordingState(state) {
    isRecording = state.isRecording;
    isPaused = state.isPaused;
    currentStepCount = state.stepCount || 0;
    startTime = state.startTime || Date.now();

    if (isRecording) {
      attachClickListener();
      ensureWidgetMounted();
      updateWidgetUI();
      startTimer();
    } else {
      detachClickListener();
      removeWidget();
      stopTimer();
    }
  }

  function attachClickListener() {
    window.addEventListener("click", handleGlobalClick, true);
  }

  function detachClickListener() {
    window.removeEventListener("click", handleGlobalClick, true);
  }

  function handleGlobalClick(event) {
    if (!isRecording || isPaused) return;

    // Ignore clicks inside our own widget overlay
    if (hostElement && hostElement.contains(event.target)) {
      return;
    }

    const clickX = event.clientX;
    const clickY = event.clientY;
    const element = event.target;
    const descriptor = generateElementDescriptor(element);

    // Show immediate live visual yellow ripple on page
    showClickRipple(clickX, clickY, currentStepCount + 1);

    // Send payload to background service worker to capture screenshot & save step
    chrome.runtime.sendMessage({
      type: "RECORD_CLICK_STEP",
      data: {
        clickX,
        clickY,
        pageX: event.pageX,
        pageY: event.pageY,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio || 1,
        pageTitle: document.title || "Web Page",
        url: window.location.href,
        elementDescriptor: descriptor,
        timestamp: new Date().toISOString()
      }
    });
  }

  // Generate clear human-readable description of clicked element
  function generateElementDescriptor(target) {
    if (!target || target === document.body || target === document.documentElement) {
      return "Click on page canvas";
    }

    // Find nearest meaningful interactive element
    const interactiveTarget = target.closest("a, button, input, select, textarea, [role='button'], [onclick]") || target;

    const tagName = interactiveTarget.tagName.toLowerCase();
    const role = interactiveTarget.getAttribute("role");
    const type = interactiveTarget.getAttribute("type");
    const placeholder = interactiveTarget.getAttribute("placeholder");
    const ariaLabel = interactiveTarget.getAttribute("aria-label");
    const title = interactiveTarget.getAttribute("title");
    const alt = interactiveTarget.getAttribute("alt");
    const id = interactiveTarget.id ? `#${interactiveTarget.id}` : "";

    // Extract text content cleanly
    let text = (interactiveTarget.innerText || interactiveTarget.textContent || "").trim();
    if (text.length > 40) {
      text = text.substring(0, 37) + "...";
    }

    // Input elements
    if (tagName === "input") {
      const inputType = type || "text";
      if (placeholder) return `Click input field "${placeholder}"`;
      if (ariaLabel) return `Click input field "${ariaLabel}"`;
      if (interactiveTarget.value) return `Click ${inputType} input ("${interactiveTarget.value.substring(0, 20)}")`;
      return `Click ${inputType} input field ${id}`.trim();
    }

    // Buttons
    if (tagName === "button" || role === "button") {
      if (text) return `Click "${text}" button`;
      if (ariaLabel) return `Click "${ariaLabel}" button`;
      if (title) return `Click "${title}" button`;
      return `Click button ${id}`.trim();
    }

    // Links
    if (tagName === "a") {
      if (text) return `Click link "${text}"`;
      if (ariaLabel) return `Click link "${ariaLabel}"`;
      if (title) return `Click link "${title}"`;
      return `Click navigation link ${id}`.trim();
    }

    // Select dropdown
    if (tagName === "select") {
      return `Click dropdown menu ${id}`.trim();
    }

    // Images
    if (tagName === "img") {
      if (alt) return `Click image "${alt}"`;
      if (title) return `Click image "${title}"`;
      return `Click image element`;
    }

    // General elements
    if (text) {
      return `Click "${text}"`;
    }

    return `Click ${tagName}${id}`;
  }

  // Visual Yellow Ripple Effect on click location
  function showClickRipple(x, y, stepNum) {
    const ripple = document.createElement("div");
    ripple.className = "sop-click-ripple";
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;

    const badge = document.createElement("div");
    badge.className = "sop-click-badge";
    badge.style.left = `${x}px`;
    badge.style.top = `${y}px`;
    badge.innerText = `Step ${stepNum}`;

    document.body.appendChild(ripple);
    document.body.appendChild(badge);

    setTimeout(() => {
      if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
      if (badge.parentNode) badge.parentNode.removeChild(badge);
    }, 1200);
  }

  function showClickFeedback(lastClick) {
    if (!lastClick) return;
    // Extra visual confirmation if needed
  }

  // --- FLOATING WIDGET DOM INJECTION ---
  function ensureWidgetMounted() {
    if (hostElement && document.body.contains(hostElement)) return;

    hostElement = document.createElement("div");
    hostElement.id = "sop-builder-floating-host";

    shadowRoot = hostElement.attachShadow({ mode: "open" });
    shadowRoot.innerHTML = `
      <style>
        :host {
          all: initial;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          z-index: 2147483647;
        }
        .widget-container {
          background: rgba(15, 23, 42, 0.92);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border: 1px solid rgba(255, 215, 0, 0.35);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5), 0 0 15px rgba(255, 215, 0, 0.2);
          border-radius: 16px;
          padding: 10px 16px;
          display: flex;
          align-items: center;
          gap: 14px;
          color: #F8FAFC;
          user-select: none;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .status-pulse {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #EF4444;
          box-shadow: 0 0 10px #EF4444;
          animation: pulseAnim 1.4s infinite;
        }
        .status-pulse.paused {
          background: #F59E0B;
          box-shadow: 0 0 10px #F59E0B;
          animation: none;
        }
        @keyframes pulseAnim {
          0% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.4; transform: scale(1.2); }
          100% { opacity: 1; transform: scale(1); }
        }
        .info-group {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .title {
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          color: #FFD700;
        }
        .meta {
          font-size: 13px;
          font-weight: 600;
          color: #E2E8F0;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .badge {
          background: rgba(255, 215, 0, 0.2);
          color: #FFD700;
          border: 1px solid rgba(255, 215, 0, 0.4);
          font-size: 11px;
          padding: 1px 7px;
          border-radius: 10px;
          font-weight: 700;
        }
        .actions {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-left: 4px;
        }
        .btn {
          border: none;
          outline: none;
          cursor: pointer;
          font-size: 12px;
          font-weight: 600;
          padding: 6px 12px;
          border-radius: 8px;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          transition: all 0.2s ease;
        }
        .btn-pause {
          background: rgba(255, 255, 255, 0.1);
          color: #F8FAFC;
        }
        .btn-pause:hover {
          background: rgba(255, 255, 255, 0.2);
        }
        .btn-stop {
          background: linear-gradient(135deg, #DC2626 0%, #991B1B 100%);
          color: #FFFFFF;
          box-shadow: 0 4px 12px rgba(220, 38, 38, 0.3);
        }
        .btn-stop:hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(220, 38, 38, 0.4);
        }
        .btn-stop:active {
          transform: translateY(0);
        }
      </style>
      <div class="widget-container" id="widgetContainer">
        <div class="status-pulse" id="statusDot"></div>
        <div class="info-group">
          <div class="title" id="statusTitle">SOP RECORDING</div>
          <div class="meta">
            <span class="badge" id="stepBadge">0 Steps</span>
            <span id="timerText">00:00</span>
          </div>
        </div>
        <div class="actions">
          <button class="btn btn-pause" id="btnPause">⏸ Pause</button>
          <button class="btn btn-stop" id="btnStop">⏹ Stop & Generate</button>
        </div>
      </div>
    `;

    document.body.appendChild(hostElement);

    // Attach event listeners inside Shadow DOM
    const btnPause = shadowRoot.getElementById("btnPause");
    const btnStop = shadowRoot.getElementById("btnStop");

    btnPause.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "TOGGLE_PAUSE_RECORDING" });
    });

    btnStop.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "STOP_RECORDING" });
    });
  }

  function updateWidgetUI() {
    if (!shadowRoot) return;
    const statusDot = shadowRoot.getElementById("statusDot");
    const statusTitle = shadowRoot.getElementById("statusTitle");
    const stepBadge = shadowRoot.getElementById("stepBadge");
    const btnPause = shadowRoot.getElementById("btnPause");

    if (stepBadge) stepBadge.innerText = `${currentStepCount} Step${currentStepCount === 1 ? "" : "s"}`;

    if (isPaused) {
      if (statusDot) statusDot.className = "status-pulse paused";
      if (statusTitle) statusTitle.innerText = "RECORDING PAUSED";
      if (btnPause) btnPause.innerHTML = "▶ Resume";
    } else {
      if (statusDot) statusDot.className = "status-pulse";
      if (statusTitle) statusTitle.innerText = "SOP RECORDING";
      if (btnPause) btnPause.innerHTML = "⏸ Pause";
    }
  }

  function removeWidget() {
    if (hostElement && hostElement.parentNode) {
      hostElement.parentNode.removeChild(hostElement);
      hostElement = null;
      shadowRoot = null;
    }
  }

  function startTimer() {
    stopTimer();
    timerInterval = setInterval(() => {
      if (!shadowRoot || !startTime) return;
      const timerText = shadowRoot.getElementById("timerText");
      if (!timerText) return;

      const elapsedMs = Date.now() - startTime;
      const totalSec = Math.floor(elapsedMs / 1000);
      const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
      const secs = String(totalSec % 60).padStart(2, "0");
      timerText.innerText = `${mins}:${secs}`;
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }
})();
