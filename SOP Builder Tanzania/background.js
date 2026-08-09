// SOP Maker - Background Service Worker (Manifest V3)

// Default state structure
const DEFAULT_STATE = {
  isRecording: false,
  isPaused: false,
  startTime: null,
  authorName: "Document created by: SOP Creator",
  sopTitle: "Standard Operating Procedure",
  sopSubtitle: "Automated Step-by-Step Workflow Guide",
  steps: []
};

// Initialize default state in storage if not set
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["isRecording", "authorName", "sopTitle"], (res) => {
    if (res.isRecording === undefined) {
      chrome.storage.local.set(DEFAULT_STATE);
    }
  });
});

// Handle incoming messages
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_RECORDING_STATE") {
    chrome.storage.local.get(null, (state) => {
      sendResponse({ state: state || DEFAULT_STATE });
    });
    return true; // Async response
  }

  if (message.type === "START_RECORDING") {
    const authorName = message.authorName || "Document created by: SOP Creator";
    const sopTitle = message.sopTitle || "Standard Operating Procedure";
    const newState = {
      isRecording: true,
      isPaused: false,
      startTime: Date.now(),
      authorName: authorName,
      sopTitle: sopTitle,
      sopSubtitle: message.sopSubtitle || "Automated Step-by-Step Workflow Guide",
      steps: []
    };

    chrome.storage.local.set(newState, () => {
      broadcastState(newState);
      sendResponse({ success: true, state: newState });
    });
    return true;
  }

  if (message.type === "TOGGLE_PAUSE_RECORDING") {
    chrome.storage.local.get(["isRecording", "isPaused"], (res) => {
      if (!res.isRecording) return;
      const newPausedState = !res.isPaused;
      chrome.storage.local.set({ isPaused: newPausedState }, () => {
        chrome.storage.local.get(null, (fullState) => {
          broadcastState(fullState);
          sendResponse({ success: true, isPaused: newPausedState });
        });
      });
    });
    return true;
  }

  if (message.type === "STOP_RECORDING") {
    chrome.storage.local.set({ isRecording: false, isPaused: false }, () => {
      chrome.storage.local.get(null, (fullState) => {
        broadcastState(fullState);

        // Open SOP Dashboard tab
        const dashboardUrl = chrome.runtime.getURL("dashboard/dashboard.html");
        chrome.tabs.create({ url: dashboardUrl });

        sendResponse({ success: true, state: fullState });
      });
    });
    return true;
  }

  if (message.type === "RECORD_CLICK_STEP") {
    handleRecordClickStep(message.data, sender.tab);
    sendResponse({ success: true });
    return true;
  }
});

// Process click event, take visible screenshot, overlay yellow marker, store step
async function handleRecordClickStep(data, senderTab) {
  try {
    const state = await getStorageData(["isRecording", "isPaused", "steps"]);
    if (!state.isRecording || state.isPaused) return;

    // Get active tab window ID
    const targetWindowId = senderTab ? senderTab.windowId : null;

    // Capture tab screenshot
    const rawDataUrl = await chrome.tabs.captureVisibleTab(targetWindowId, {
      format: "png",
      quality: 95
    });

    if (!rawDataUrl) {
      console.warn("Failed to capture screenshot");
      return;
    }

    const currentSteps = state.steps || [];
    const stepNumber = currentSteps.length + 1;

    // Overlay bright yellow click marker & step badge on captured screenshot
    const processedScreenshot = await drawYellowMarkerOnScreenshot(
      rawDataUrl,
      data.clickX,
      data.clickY,
      data.devicePixelRatio || 1,
      stepNumber
    );

    const newStep = {
      id: "step_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      stepNumber: stepNumber,
      heading: `Step ${stepNumber}: ${data.elementDescriptor}`,
      instructions: `Click on ${data.elementDescriptor} on page "${data.pageTitle}".`,
      actionDescription: data.elementDescriptor,
      pageTitle: data.pageTitle,
      url: data.url,
      timestamp: data.timestamp || new Date().toISOString(),
      clickX: data.clickX,
      clickY: data.clickY,
      screenshot: processedScreenshot
    };

    currentSteps.push(newStep);

    await setStorageData({ steps: currentSteps });

    // Notify tab content script of newly added step
    if (senderTab && senderTab.id) {
      chrome.tabs.sendMessage(senderTab.id, {
        type: "STEP_ADDED",
        stepCount: currentSteps.length,
        lastClick: { x: data.clickX, y: data.clickY }
      }).catch(() => {});
    }
  } catch (error) {
    console.error("Error processing step recording:", error);
  }
}

// Canvas processing helper using OffscreenCanvas in MV3 Service Worker
async function drawYellowMarkerOnScreenshot(dataUrl, clickX, clickY, dpr, stepNum) {
  try {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    const imageBitmap = await createImageBitmap(blob);

    const width = imageBitmap.width;
    const height = imageBitmap.height;

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");

    // Draw base screenshot
    ctx.drawImage(imageBitmap, 0, 0);

    // Calculate actual pixel coordinates on canvas
    const targetX = clickX * dpr;
    const targetY = clickY * dpr;

    ctx.save();

    // 1. Soft yellow outer glow circle
    ctx.beginPath();
    ctx.arc(targetX, targetY, 32 * dpr, 0, 2 * Math.PI);
    ctx.fillStyle = "rgba(255, 215, 0, 0.3)";
    ctx.fill();

    // 2. Solid bright yellow border ring
    ctx.beginPath();
    ctx.arc(targetX, targetY, 24 * dpr, 0, 2 * Math.PI);
    ctx.lineWidth = 5 * dpr;
    ctx.strokeStyle = "#FFD700";
    ctx.shadowColor = "#FFD700";
    ctx.shadowBlur = 14 * dpr;
    ctx.stroke();

    // 3. Center yellow dot
    ctx.beginPath();
    ctx.arc(targetX, targetY, 10 * dpr, 0, 2 * Math.PI);
    ctx.fillStyle = "#FFD700";
    ctx.fill();

    // 4. Center dark point
    ctx.beginPath();
    ctx.arc(targetX, targetY, 4 * dpr, 0, 2 * Math.PI);
    ctx.fillStyle = "#0F172A";
    ctx.fill();

    // 5. Step Number Pill Badge overlay
    const badgeText = `Step ${stepNum}`;
    const fontSize = Math.max(14, Math.round(14 * dpr));
    ctx.font = `bold ${fontSize}px sans-serif`;
    const textMetrics = ctx.measureText(badgeText);
    const textWidth = textMetrics.width;
    const paddingX = 10 * dpr;
    const badgeHeight = 26 * dpr;

    // Positioning badge top-right of click point
    let badgeX = targetX + 16 * dpr;
    let badgeY = targetY - 30 * dpr;

    // Boundary check so badge doesn't go off canvas edges
    if (badgeX + textWidth + paddingX * 2 > width) {
      badgeX = targetX - (textWidth + paddingX * 2 + 16 * dpr);
    }
    if (badgeY < 0) {
      badgeY = targetY + 16 * dpr;
    }

    // Draw Badge Background Pill
    ctx.beginPath();
    const cornerRadius = 8 * dpr;
    const bw = textWidth + paddingX * 2;
    const bh = badgeHeight;
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(badgeX, badgeY, bw, bh, cornerRadius);
    } else {
      ctx.rect(badgeX, badgeY, bw, bh);
    }

    ctx.fillStyle = "#FFD700";
    ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
    ctx.shadowBlur = 10 * dpr;
    ctx.fill();

    // Draw Badge Text
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#0F172A";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeText, badgeX + bw / 2, badgeY + bh / 2 + 1 * dpr);

    ctx.restore();

    // Convert canvas to base64 Data URL
    const processedBlob = await canvas.convertToBlob({ type: "image/png", quality: 0.92 });
    return await blobToDataURL(processedBlob);
  } catch (err) {
    console.error("Error drawing yellow marker on canvas:", err);
    return dataUrl;
  }
}

function blobToDataURL(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

function broadcastState(state) {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { type: "STATE_CHANGED", state }).catch(() => {});
      }
    }
  });
}

function getStorageData(keys) {
  return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
}

function setStorageData(data) {
  return new Promise((resolve) => chrome.storage.local.set(data, resolve));
}
