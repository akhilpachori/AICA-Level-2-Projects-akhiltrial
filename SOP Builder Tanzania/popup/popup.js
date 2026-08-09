document.addEventListener("DOMContentLoaded", () => {
  const authorNameInput = document.getElementById("authorName");
  const sopTitleInput = document.getElementById("sopTitle");

  const btnStart = document.getElementById("btnStart");
  const btnPause = document.getElementById("btnPause");
  const btnStop = document.getElementById("btnStop");
  const btnDashboard = document.getElementById("btnDashboard");

  const statusIndicator = document.getElementById("statusIndicator");
  const statusLbl = document.getElementById("statusLbl");
  const recordingCard = document.getElementById("recordingCard");
  const stepCountVal = document.getElementById("stepCount");
  const timerTextVal = document.getElementById("timerText");

  let timerInterval = null;
  let startTime = null;

  // Sync initial state
  chrome.runtime.sendMessage({ type: "GET_RECORDING_STATE" }, (response) => {
    if (chrome.runtime.lastError || !response) return;
    const state = response.state;
    if (state.authorName && !authorNameInput.value) authorNameInput.value = state.authorName;
    if (state.sopTitle && !sopTitleInput.value) sopTitleInput.value = state.sopTitle;
    updateUI(state);
  });

  // Auto-save form inputs to storage
  authorNameInput.addEventListener("input", () => {
    chrome.storage.local.set({ authorName: authorNameInput.value.trim() });
  });

  sopTitleInput.addEventListener("input", () => {
    chrome.storage.local.set({ sopTitle: sopTitleInput.value.trim() });
  });

  // Action listeners
  btnStart.addEventListener("click", () => {
    const authorName = authorNameInput.value.trim() || "Document created by: SOP Creator";
    const sopTitle = sopTitleInput.value.trim() || "Standard Operating Procedure";

    chrome.runtime.sendMessage(
      {
        type: "START_RECORDING",
        authorName: authorName,
        sopTitle: sopTitle
      },
      (res) => {
        if (res && res.state) {
          updateUI(res.state);
        }
      }
    );
  });

  btnPause.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "TOGGLE_PAUSE_RECORDING" }, (res) => {
      chrome.runtime.sendMessage({ type: "GET_RECORDING_STATE" }, (resp) => {
        if (resp && resp.state) updateUI(resp.state);
      });
    });
  });

  btnStop.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "STOP_RECORDING" }, (res) => {
      if (res && res.state) {
        updateUI(res.state);
      }
      window.close(); // Close popup after stopping
    });
  });

  btnDashboard.addEventListener("click", () => {
    const dashboardUrl = chrome.runtime.getURL("dashboard/dashboard.html");
    chrome.tabs.create({ url: dashboardUrl });
  });

  // Listen for background state updates
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "STATE_CHANGED") {
      updateUI(message.state);
    }
  });

  function updateUI(state) {
    const isRecording = state.isRecording;
    const isPaused = state.isPaused;
    const steps = state.steps || [];
    startTime = state.startTime || Date.now();

    if (isRecording) {
      recordingCard.classList.remove("hidden");
      btnStart.classList.add("hidden");
      btnPause.classList.remove("hidden");
      btnStop.classList.remove("hidden");

      stepCountVal.innerText = steps.length;

      if (isPaused) {
        statusIndicator.className = "status-indicator paused";
        statusLbl.innerText = "PAUSED";
        btnPause.querySelector(".btn-label").innerText = "Resume";
        btnPause.querySelector(".btn-icon").innerText = "▶";
      } else {
        statusIndicator.className = "status-indicator active";
        statusLbl.innerText = "RECORDING";
        btnPause.querySelector(".btn-label").innerText = "Pause";
        btnPause.querySelector(".btn-icon").innerText = "⏸";
      }

      startTimer();
    } else {
      recordingCard.classList.add("hidden");
      btnStart.classList.remove("hidden");
      btnPause.classList.add("hidden");
      btnStop.classList.add("hidden");

      statusIndicator.className = "status-indicator";
      statusLbl.innerText = "IDLE";
      stopTimer();
    }
  }

  function startTimer() {
    stopTimer();
    timerInterval = setInterval(() => {
      if (!startTime) return;
      const elapsedSec = Math.floor((Date.now() - startTime) / 1000);
      const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
      const secs = String(elapsedSec % 60).padStart(2, "0");
      timerTextVal.innerText = `${mins}:${secs}`;
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }
});
