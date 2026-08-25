/* ==========================================================
   ALLERSTAMP — frontend logic
   Talks to the real backend: /api/auth, /api/profile,
   /api/allergens, /api/scan, /api/scan/compare
   ========================================================== */

const API_BASE = ""; // same-origin, since Express serves this file too

let state = {
  token: null,
  user: null,
  allergenCatalog: [],      // canonical allergens from GET /api/allergens
  customAllergens: [],      // this user's private custom allergens: [{name, synonyms}]
  selectedAllergens: new Set(),
  currentFile: null,        // File object for the active scan
  lastScan: null,           // most recent /api/scan response
  lastScanId: null,
  compareFile: null,
};

/* ---------------- helpers ---------------- */

function showToast(msg, ms = 2600) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove("show"), ms);
}

function setStep(stepName) {
  document.querySelectorAll(".step").forEach((el) => {
    const s = el.dataset.step;
    el.classList.remove("active", "done");
    const order = ["profile", "scan", "ocr", "result"];
    const currentIdx = order.indexOf(stepName === "compare" ? "result" : stepName);
    const thisIdx = order.indexOf(s);
    if (thisIdx < currentIdx) el.classList.add("done");
    if (thisIdx === currentIdx) el.classList.add("active");
  });
}

function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

async function api(path, options = {}) {
  const { method = "GET", body, isForm = false } = options;
  const headers = {};
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  if (!isForm && body) headers["Content-Type"] = "application/json";

  const res = await fetch(API_BASE + path, {
    method,
    headers,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/* ---------------- boot: guest auth + allergen catalog ---------------- */

async function boot() {
  try {
    const guest = await api("/api/auth/guest", { method: "POST" });
    state.token = guest.token;
    state.user = guest;
  } catch (err) {
    showToast("Could not connect to server. Check your connection.");
    console.error(err);
    return;
  }

  try {
    state.allergenCatalog = await api("/api/allergens");
  } catch (err) {
    showToast("Could not load allergen list.");
    console.error(err);
    state.allergenCatalog = [];
  }

  renderAllergenGrid();

  if (state.allergenCatalog.length === 0) {
    showToast("No allergens found. Run \"npm run seed\" on the backend, then reload.", 6000);
  }

  setStep("profile");
  showScreen("screen-profile");
}

/* ---------------- SCREEN 1: profile ---------------- */

const ALLERGEN_ICONS = {
  Milk: "🥛", Peanut: "🥜", Soy: "🌱", Egg: "🥚",
  "Tree Nuts": "🌰", Wheat: "🌾", Gluten: "🍞", Fish: "🐟",
  Shellfish: "🦐", Sesame: "🫘", Mustard: "🌭", Sulphites: "🍷",
};

function renderAllergenGrid() {
  const grid = document.getElementById("allergenGrid");
  grid.innerHTML = "";

  state.allergenCatalog.forEach((name) => {
    const chip = document.createElement("div");
    chip.className = "allergen-chip";
    chip.dataset.name = name;
    chip.innerHTML = `<div class="box">✓</div><span>${ALLERGEN_ICONS[name] || "•"} ${name}</span>`;
    chip.addEventListener("click", () => toggleAllergen(name, chip));
    grid.appendChild(chip);
  });

  state.customAllergens.forEach((custom) => {
    const chip = document.createElement("div");
    chip.className = "allergen-chip custom";
    chip.dataset.name = custom.name;
    chip.innerHTML = `<div class="box">✓</div><span>• ${custom.name}</span><span class="remove-x" title="Remove">✕</span>`;
    chip.addEventListener("click", (e) => {
      if (e.target.classList.contains("remove-x")) {
        e.stopPropagation();
        removeCustomAllergen(custom.name);
        return;
      }
      toggleAllergen(custom.name, chip);
    });
    grid.appendChild(chip);
  });
}

function toggleAllergen(name, chipEl) {
  if (state.selectedAllergens.has(name)) {
    state.selectedAllergens.delete(name);
    chipEl.classList.remove("checked");
  } else {
    state.selectedAllergens.add(name);
    chipEl.classList.add("checked");
  }
  document.getElementById("btnProfileNext").disabled = state.selectedAllergens.size === 0;
}

document.getElementById("btnAddCustomAllergen").addEventListener("click", async () => {
  const nameInput = document.getElementById("customNameInput");
  const synInput = document.getElementById("customSynonymsInput");
  const btn = document.getElementById("btnAddCustomAllergen");

  const name = nameInput.value.trim();
  if (!name) {
    showToast("Enter a name for your custom allergen first.");
    return;
  }
  const synonyms = synInput.value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  btn.disabled = true;
  btn.textContent = "Adding…";
  try {
    const result = await api("/api/profile/custom-allergen", {
      method: "POST",
      body: { name, synonyms },
    });
    state.customAllergens = result.customAllergens;
    state.selectedAllergens = new Set(result.allergyProfile);

    nameInput.value = "";
    synInput.value = "";
    renderAllergenGrid();

    // re-apply "checked" class to whatever's selected, since the grid was rebuilt
    document.querySelectorAll(".allergen-chip").forEach((chip) => {
      if (state.selectedAllergens.has(chip.dataset.name)) chip.classList.add("checked");
    });
    document.getElementById("btnProfileNext").disabled = state.selectedAllergens.size === 0;

    showToast(`Added "${name}" to your allergy profile.`);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "+ Add custom allergen";
  }
});

async function removeCustomAllergen(name) {
  try {
    const result = await api(`/api/profile/custom-allergen/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
    state.customAllergens = result.customAllergens;
    state.selectedAllergens = new Set(result.allergyProfile);
    renderAllergenGrid();
    document.querySelectorAll(".allergen-chip").forEach((chip) => {
      if (state.selectedAllergens.has(chip.dataset.name)) chip.classList.add("checked");
    });
    document.getElementById("btnProfileNext").disabled = state.selectedAllergens.size === 0;
    showToast(`Removed "${name}".`);
  } catch (err) {
    showToast(err.message);
  }
}

document.getElementById("btnProfileNext").addEventListener("click", async () => {
  const btn = document.getElementById("btnProfileNext");
  btn.disabled = true;
  btn.textContent = "Saving…";
  try {
    await api("/api/profile", {
      method: "PUT",
      body: { allergyProfile: Array.from(state.selectedAllergens) },
    });
    setStep("scan");
    showScreen("screen-scan");
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Save profile & continue";
  }
});

/* ---------------- SCREEN 2: scan capture ---------------- */

function wireDropzone(dropzoneId, inputId, onFile) {
  const dropzone = document.getElementById(dropzoneId);
  const input = document.getElementById(inputId);

  dropzone.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    if (input.files && input.files[0]) onFile(input.files[0]);
  });

  ["dragover", "dragenter"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("drag");
    })
  );
  ["dragleave", "drop"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag");
    })
  );
  dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) onFile(file);
  });
}

wireDropzone("dropzone", "fileInput", (file) => {
  state.currentFile = file;
  const url = URL.createObjectURL(file);
  document.getElementById("previewImg").src = url;
  document.getElementById("scanUploadArea").style.display = "none";
  document.getElementById("scanPreviewArea").style.display = "block";
});

document.getElementById("btnRetake").addEventListener("click", () => {
  state.currentFile = null;
  document.getElementById("fileInput").value = "";
  document.getElementById("scanUploadArea").style.display = "block";
  document.getElementById("scanPreviewArea").style.display = "none";
});

document.getElementById("btnRunOcr").addEventListener("click", () => runScan(state.currentFile));

/* ---------------- SCREEN 3: OCR + mapping ---------------- */

function fakeProgressTo(targetPct, label, duration = 900) {
  return new Promise((resolve) => {
    const fill = document.getElementById("progressFill");
    const text = document.getElementById("progressText");
    text.textContent = label;
    const start = parseFloat(fill.style.width) || 0;
    const startTime = performance.now();

    function tick(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const pct = start + (targetPct - start) * t;
      fill.style.width = pct + "%";
      if (t < 1) requestAnimationFrame(tick);
      else resolve();
    }
    requestAnimationFrame(tick);
  });
}

async function runScan(file) {
  if (!file) return;

  setStep("ocr");
  showScreen("screen-ocr");
  document.getElementById("ocrLowConfidence").style.display = "none";
  document.getElementById("ocrGoodText").style.display = "none";
  document.getElementById("progressFill").style.width = "0%";

  await fakeProgressTo(25, "Uploading image…");

  const formData = new FormData();
  formData.append("image", file);
  formData.append("productName", "");

  try {
    await fakeProgressTo(55, "Running Tesseract OCR…");
    const result = await api("/api/scan", { method: "POST", body: formData, isForm: true });
    await fakeProgressTo(100, "Done.");

    state.lastScan = result;
    state.lastScanId = result.scanId;
    renderOcrResult(result);
  } catch (err) {
    if (err.status === 422 && err.data && err.data.status === "LOW_CONFIDENCE") {
      document.getElementById("confVal").textContent = Math.round(err.data.ocrConfidence);
      document.getElementById("ocrLowConfidence").style.display = "block";
      document.getElementById("progressFill").style.width = "100%";
      document.getElementById("progressText").textContent = "Low confidence — see below.";
    } else {
      showToast(err.message || "Scan failed. Try again.");
      setStep("scan");
      showScreen("screen-scan");
    }
  }
}

document.getElementById("btnRetryFromLow").addEventListener("click", () => {
  state.currentFile = null;
  document.getElementById("fileInput").value = "";
  document.getElementById("scanUploadArea").style.display = "block";
  document.getElementById("scanPreviewArea").style.display = "none";
  setStep("scan");
  showScreen("screen-scan");
});

function renderOcrResult(result) {
  document.getElementById("ocrGoodText").style.display = "block";

  const confBadge = document.getElementById("confBadge");
  const confPct = Math.round(result.ocrConfidence);
  confBadge.textContent = `${confPct}% confidence`;
  confBadge.className = "confidence-badge " + (confPct >= 60 ? "conf-good" : "conf-low");

  const rawBox = document.getElementById("rawTextBox");
  rawBox.textContent = buildHighlightedText(result);

  const mappingRows = document.getElementById("mappingRows");
  mappingRows.innerHTML = "";
  if (result.matchedAllergens.length === 0) {
    mappingRows.innerHTML = '<div class="map-row" style="color:var(--ink-soft);">No allergens from your profile detected in this label.</div>';
  } else {
    result.matchedAllergens.forEach((m) => {
      const row = document.createElement("div");
      row.className = "map-row";
      row.innerHTML =
        '<span class="found">' + m.matchedIngredient + '</span>' +
        '<span class="arrow">→</span>' +
        '<span class="target ' + (m.status === "MATCH" ? "direct" : "advisory") + '">' + m.allergen + '</span>';
      mappingRows.appendChild(row);
    });
  }
}

function buildHighlightedText(result) {
  return result.matchedAllergens.length
    ? result.matchedAllergens.map((m) => "• " + m.matchedIngredient + " → " + m.allergen + " (" + m.status + ")").join("\n")
    : "No flagged ingredients found in the scanned text.";
}

document.getElementById("btnSeeVerdict").addEventListener("click", () => renderVerdict(state.lastScan));

/* ---------------- SCREEN 4: verdict stamp ---------------- */

const STAMP_SVGS = {
  RED: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="none" stroke="#B8402A" stroke-width="4"/><circle cx="50" cy="50" r="38" fill="none" stroke="#B8402A" stroke-width="1.5"/><text x="50" y="46" text-anchor="middle" font-family="IBM Plex Mono" font-size="13" font-weight="700" fill="#B8402A">DO NOT</text><text x="50" y="62" text-anchor="middle" font-family="IBM Plex Mono" font-size="13" font-weight="700" fill="#B8402A">CONSUME</text></svg>',
  YELLOW: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="none" stroke="#B9822B" stroke-width="4"/><circle cx="50" cy="50" r="38" fill="none" stroke="#B9822B" stroke-width="1.5"/><text x="50" y="46" text-anchor="middle" font-family="IBM Plex Mono" font-size="12" font-weight="700" fill="#B9822B">USE</text><text x="50" y="62" text-anchor="middle" font-family="IBM Plex Mono" font-size="12" font-weight="700" fill="#B9822B">CAUTION</text></svg>',
  GREEN: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="none" stroke="#3E6B49" stroke-width="4"/><circle cx="50" cy="50" r="38" fill="none" stroke="#3E6B49" stroke-width="1.5"/><text x="50" y="46" text-anchor="middle" font-family="IBM Plex Mono" font-size="13" font-weight="700" fill="#3E6B49">CLEARED</text><text x="50" y="62" text-anchor="middle" font-family="IBM Plex Mono" font-size="13" font-weight="700" fill="#3E6B49">FOR USE</text></svg>',
};

const VERDICT_META = {
  RED: { cls: "verdict-red", label: "MATCH DETECTED", sub: "Contains a flagged allergen" },
  YELLOW: { cls: "verdict-amber", label: "AWARENESS FLAG", sub: "May contain traces" },
  GREEN: { cls: "verdict-green", label: "NO MATCH", sub: "Clear of your listed allergens" },
};

function renderVerdict(result) {
  setStep("result");
  showScreen("screen-result");

  const verdictKey = result.verdict === "RED" ? "RED" : result.verdict === "YELLOW" ? "YELLOW" : "GREEN";
  const meta = VERDICT_META[verdictKey];

  const stage = document.getElementById("stampStage");
  stage.innerHTML =
    '<div class="stamp ' + meta.cls + '">' + STAMP_SVGS[verdictKey] + '</div>' +
    '<div class="stamp-verdict">' + meta.label + '</div>' +
    '<div class="stamp-sub">' + meta.sub + '</div>';

  const flagList = document.getElementById("flagList");
  flagList.innerHTML = "";
  result.matchedAllergens.forEach((m) => {
    const item = document.createElement("div");
    item.className = "flag-item" + (m.status === "AWARENESS" ? " advisory" : "");
    item.innerHTML =
      '<div class="txt">' +
      '<div class="ing">' + m.matchedIngredient + '</div>' +
      '<div class="allergen">' + m.allergen + ' · ' + (m.status === "MATCH" ? "direct ingredient" : "may contain trace") + '</div>' +
      '</div>';
    flagList.appendChild(item);
  });

  const explainContent = document.getElementById("explainContent");
  explainContent.innerHTML = '<div class="skeleton" style="width:96%;"></div><div class="skeleton" style="width:88%;"></div><div class="skeleton" style="width:64%;"></div>';
  setTimeout(() => {
    explainContent.innerHTML = "<p>" + result.aiExplanation + "</p>";
  }, 500);
}

document.getElementById("btnScanAnother").addEventListener("click", () => {
  state.currentFile = null;
  document.getElementById("fileInput").value = "";
  document.getElementById("scanUploadArea").style.display = "block";
  document.getElementById("scanPreviewArea").style.display = "none";
  setStep("scan");
  showScreen("screen-scan");
});

/* ---------------- SCREEN 5: compare ---------------- */

document.getElementById("btnCompare").addEventListener("click", () => {
  document.getElementById("compareUploadArea").style.display = "block";
  document.getElementById("compareResultArea").style.display = "none";
  document.getElementById("fileInputCompare").value = "";
  showScreen("screen-compare");
});

wireDropzone("dropzoneCompare", "fileInputCompare", (file) => runCompareScan(file));

async function runCompareScan(file) {
  if (!state.lastScanId) {
    showToast("Scan a first product before comparing.");
    return;
  }
  document.getElementById("compareDesc").textContent = "Reading second label…";

  const formData = new FormData();
  formData.append("image", file);
  formData.append("productName", "");

  try {
    const secondScan = await api("/api/scan", { method: "POST", body: formData, isForm: true });
    const comparison = await api("/api/scan/compare", {
      method: "POST",
      body: { scanIds: [state.lastScanId, secondScan.scanId] },
    });
    renderCompare(comparison);
  } catch (err) {
    if (err.status === 422) {
      showToast("Second image was too unclear to read. Try again with better lighting.");
    } else {
      showToast(err.message || "Comparison failed.");
    }
    document.getElementById("compareDesc").textContent = "Scan a second product to compare against your last scan.";
  }
}

function renderCompare(comparison) {
  document.getElementById("compareUploadArea").style.display = "none";
  document.getElementById("compareResultArea").style.display = "block";
  document.getElementById("compareDesc").textContent = "Side by side against your allergy profile.";

  const table = document.getElementById("compareTable");
  const pillClass = { RED: "red", YELLOW: "amber", GREEN: "green" };
  const pillLabel = { RED: "MATCH", YELLOW: "CAUTION", GREEN: "CLEAR" };

  let rows = '<tr><th>Product</th><th>Verdict</th><th>Flags</th></tr>';
  comparison.comparison.forEach((c) => {
    rows +=
      '<tr><td>' + c.productName + '</td>' +
      '<td><span class="pill ' + pillClass[c.verdict] + '">' + pillLabel[c.verdict] + '</span></td>' +
      '<td>' + (c.matchedAllergens.map((m) => m.allergen).join(", ") || "—") + '</td></tr>';
  });
  table.innerHTML = rows;

  const rec = document.getElementById("compareRecommendation");
  rec.style.display = "block";
  rec.innerHTML = '<div class="h">Recommendation</div><p>' + comparison.recommendation + "</p>";
}

document.getElementById("btnBackToResult").addEventListener("click", () => {
  setStep("result");
  showScreen("screen-result");
});

document.getElementById("btnStartOver").addEventListener("click", () => {
  state.currentFile = null;
  state.lastScan = null;
  state.lastScanId = null;
  document.getElementById("fileInput").value = "";
  document.getElementById("scanUploadArea").style.display = "block";
  document.getElementById("scanPreviewArea").style.display = "none";
  setStep("scan");
  showScreen("screen-scan");
});

/* ---------------- go ---------------- */
boot();
