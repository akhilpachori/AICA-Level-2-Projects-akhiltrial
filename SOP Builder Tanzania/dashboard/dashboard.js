// SOP Maker - Workspace Dashboard & PDF Generator

document.addEventListener("DOMContentLoaded", () => {
  const sopTitleInput = document.getElementById("sopTitleInput");
  const sopSubtitleInput = document.getElementById("sopSubtitleInput");
  const authorNameInput = document.getElementById("authorNameInput");
  const createdDateVal = document.getElementById("createdDateVal");
  const totalStepsVal = document.getElementById("totalStepsVal");

  const stepsList = document.getElementById("stepsList");
  const emptyState = document.getElementById("emptyState");
  const footerAuthor = document.getElementById("footerAuthor");

  const btnSave = document.getElementById("btnSave");
  const btnAddNote = document.getElementById("btnAddNote");
  const btnExportJson = document.getElementById("btnExportJson");
  const btnPrint = document.getElementById("btnPrint");
  const btnExportPdf = document.getElementById("btnExportPdf");

  // Lightbox elements
  const lightboxModal = document.getElementById("lightboxModal");
  const lightboxBackdrop = document.getElementById("lightboxBackdrop");
  const lightboxClose = document.getElementById("lightboxClose");
  const lightboxImg = document.getElementById("lightboxImg");
  const lightboxCaption = document.getElementById("lightboxCaption");

  let currentSop = {
    sopTitle: "Standard Operating Procedure",
    sopSubtitle: "Automated Step-by-Step Workflow Guide",
    authorName: "Document created by: SOP Creator",
    steps: []
  };

  // Set today's date formatted nicely
  const todayStr = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
  createdDateVal.innerText = todayStr;

  // Load SOP state from storage
  chrome.storage.local.get(null, (data) => {
    if (data) {
      if (data.sopTitle) currentSop.sopTitle = data.sopTitle;
      if (data.sopSubtitle) currentSop.sopSubtitle = data.sopSubtitle;
      if (data.authorName) currentSop.authorName = data.authorName;
      if (Array.isArray(data.steps)) currentSop.steps = data.steps;
    }

    sopTitleInput.value = currentSop.sopTitle;
    sopSubtitleInput.value = currentSop.sopSubtitle;
    authorNameInput.value = currentSop.authorName;
    footerAuthor.innerText = currentSop.authorName;

    renderSteps();
  });

  // Sync inputs with state & storage
  sopTitleInput.addEventListener("input", () => {
    currentSop.sopTitle = sopTitleInput.value;
    saveToStorage();
  });

  sopSubtitleInput.addEventListener("input", () => {
    currentSop.sopSubtitle = sopSubtitleInput.value;
    saveToStorage();
  });

  authorNameInput.addEventListener("input", () => {
    currentSop.authorName = authorNameInput.value;
    footerAuthor.innerText = authorNameInput.value;
    saveToStorage();
  });

  btnSave.addEventListener("click", () => {
    saveToStorage();
    showToast("Progress saved successfully!");
  });

  btnAddNote.addEventListener("click", () => {
    const newNoteStep = {
      id: "note_" + Date.now(),
      isSectionNote: true,
      heading: "Section Header / Important Note",
      instructions: "Add custom instructions or overview notes for this section here..."
    };

    currentSop.steps.push(newNoteStep);
    saveToStorage();
    renderSteps();
  });

  btnExportJson.addEventListener("click", () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(currentSop, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `${cleanFilename(currentSop.sopTitle)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  });

  btnPrint.addEventListener("click", () => {
    window.print();
  });

  // PDF Generation via html2pdf engine
  btnExportPdf.addEventListener("click", async () => {
    const docElement = document.getElementById("sopDocument");
    const originalText = btnExportPdf.innerHTML;

    btnExportPdf.innerHTML = "<span>⏳ Generating PDF...</span>";
    btnExportPdf.disabled = true;

    // Temporarily apply print optimizations
    document.body.classList.add("exporting-pdf");

    const pdfFilename = `${cleanFilename(currentSop.sopTitle)}.pdf`;

    const opt = {
      margin: [8, 8, 8, 8],
      filename: pdfFilename,
      image: { type: "jpeg", quality: 0.95 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        logging: false
      },
      jsPDF: {
        unit: "mm",
        format: "a4",
        orientation: "portrait"
      },
      pagebreak: { mode: ["css", "legacy"] }
    };

    try {
      if (typeof window.html2pdf === "function") {
        await window.html2pdf().set(opt).from(docElement).save();
      } else {
        // Fallback to native print window
        window.print();
      }
      showToast("PDF Downloaded successfully!");
    } catch (err) {
      console.error("PDF generation error:", err);
      window.print();
    } finally {
      document.body.classList.remove("exporting-pdf");
      btnExportPdf.innerHTML = originalText;
      btnExportPdf.disabled = false;
    }
  });

  // Render Steps Cards
  function renderSteps() {
    stepsList.innerHTML = "";
    const steps = currentSop.steps || [];

    totalStepsVal.innerText = `${steps.length} Step${steps.length === 1 ? "" : "s"}`;

    if (steps.length === 0) {
      emptyState.classList.remove("hidden");
      return;
    } else {
      emptyState.classList.add("hidden");
    }

    let actualStepIndex = 1;

    steps.forEach((step, index) => {
      if (step.isSectionNote) {
        // Render Section Header Note Card
        const noteCard = document.createElement("div");
        noteCard.className = "section-note-card";
        noteCard.innerHTML = `
          <div class="step-card-header">
            <span class="cover-badge">SECTION HEADER</span>
            <div class="step-actions">
              <button class="btn-icon-sm btn-up" title="Move Up">▲</button>
              <button class="btn-icon-sm btn-down" title="Move Down">▼</button>
              <button class="btn-icon-sm btn-delete" title="Delete">🗑</button>
            </div>
          </div>
          <input type="text" class="note-title-input" value="${escapeHtml(step.heading || '')}" placeholder="Section Title..." />
          <textarea class="note-instructions-textarea" placeholder="Section instructions / notes...">${escapeHtml(step.instructions || '')}</textarea>
        `;

        // Event listeners
        const titleInput = noteCard.querySelector(".note-title-input");
        const instructionsInput = noteCard.querySelector(".note-instructions-textarea");

        titleInput.addEventListener("input", () => {
          step.heading = titleInput.value;
          saveToStorage();
        });

        instructionsInput.addEventListener("input", () => {
          step.instructions = instructionsInput.value;
          saveToStorage();
        });

        bindCardControls(noteCard, index);
        stepsList.appendChild(noteCard);
      } else {
        // Render Standard Recorded Step Card
        const stepNum = actualStepIndex++;

        const stepCard = document.createElement("div");
        stepCard.className = "step-card";
        stepCard.innerHTML = `
          <div class="step-card-header">
            <span class="step-badge">Step ${stepNum}</span>
            <div class="step-actions no-print">
              <button class="btn-icon-sm btn-up" title="Move Up">▲</button>
              <button class="btn-icon-sm btn-down" title="Move Down">▼</button>
              <button class="btn-icon-sm btn-delete" title="Delete Step">🗑</button>
            </div>
          </div>

          <div class="form-group">
            <label class="meta-label">STEP HEADING</label>
            <input type="text" class="step-heading-input" value="${escapeHtml(step.heading || `Step ${stepNum}: ${step.actionDescription || ''}`)}" placeholder="e.g. Step 1: Click Login Button" />
          </div>

          <div class="form-group">
            <label class="meta-label">STEP INSTRUCTIONS & NOTES</label>
            <textarea class="step-instructions-textarea" placeholder="Write detailed instructions for this step...">${escapeHtml(step.instructions || '')}</textarea>
          </div>

          ${
            step.screenshot
              ? `<div class="step-image-wrap">
                  <img src="${step.screenshot}" class="step-img" alt="Step ${stepNum} Screenshot" />
                  <button class="btn-zoom no-print">🔍 View Full Image</button>
                </div>`
              : ""
          }

          <div class="step-meta-footer">
            <span>Action: <strong>${escapeHtml(step.actionDescription || "Click")}</strong></span>
            ${step.url ? `<a href="${escapeHtml(step.url)}" target="_blank" class="step-url-link">${escapeHtml(truncateUrl(step.url))}</a>` : ""}
          </div>
        `;

        // Inputs binding
        const headingInput = stepCard.querySelector(".step-heading-input");
        const instructionsInput = stepCard.querySelector(".step-instructions-textarea");
        const btnZoom = stepCard.querySelector(".btn-zoom");

        headingInput.addEventListener("input", () => {
          step.heading = headingInput.value;
          saveToStorage();
        });

        instructionsInput.addEventListener("input", () => {
          step.instructions = instructionsInput.value;
          saveToStorage();
        });

        if (btnZoom && step.screenshot) {
          btnZoom.addEventListener("click", () => {
            openLightbox(step.screenshot, step.heading || `Step ${stepNum}`);
          });
        }

        bindCardControls(stepCard, index);
        stepsList.appendChild(stepCard);
      }
    });
  }

  function bindCardControls(cardElement, index) {
    const btnUp = cardElement.querySelector(".btn-up");
    const btnDown = cardElement.querySelector(".btn-down");
    const btnDelete = cardElement.querySelector(".btn-delete");

    btnUp.addEventListener("click", () => {
      if (index > 0) {
        const temp = currentSop.steps[index];
        currentSop.steps[index] = currentSop.steps[index - 1];
        currentSop.steps[index - 1] = temp;
        saveToStorage();
        renderSteps();
      }
    });

    btnDown.addEventListener("click", () => {
      if (index < currentSop.steps.length - 1) {
        const temp = currentSop.steps[index];
        currentSop.steps[index] = currentSop.steps[index + 1];
        currentSop.steps[index + 1] = temp;
        saveToStorage();
        renderSteps();
      }
    });

    btnDelete.addEventListener("click", () => {
      currentSop.steps.splice(index, 1);
      saveToStorage();
      renderSteps();
    });
  }

  // Lightbox functions
  function openLightbox(src, caption) {
    lightboxImg.src = src;
    lightboxCaption.innerText = caption;
    lightboxModal.classList.remove("hidden");
  }

  function closeLightbox() {
    lightboxModal.classList.add("hidden");
  }

  lightboxClose.addEventListener("click", closeLightbox);
  lightboxBackdrop.addEventListener("click", closeLightbox);

  function saveToStorage() {
    chrome.storage.local.set({
      sopTitle: currentSop.sopTitle,
      sopSubtitle: currentSop.sopSubtitle,
      authorName: currentSop.authorName,
      steps: currentSop.steps
    });
  }

  function cleanFilename(str) {
    return (str || "SOP_Document").replace(/[^a-zA-Z0-9_-]/g, "_");
  }

  function truncateUrl(url) {
    if (!url) return "";
    return url.length > 50 ? url.substring(0, 47) + "..." : url;
  }

  function escapeHtml(text) {
    if (!text) return "";
    return text.replace(/[&<>"']/g, (m) => {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
      }[m];
    });
  }

  function showToast(message) {
    const toast = document.createElement("div");
    toast.style.cssText = `
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      background: #FFD700;
      color: #0F172A;
      font-weight: 800;
      font-size: 13px;
      padding: 10px 20px;
      border-radius: 20px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.5);
      z-index: 99999;
      animation: fadeIn 0.3s forwards;
    `;
    toast.innerText = message;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 2500);
  }
});
