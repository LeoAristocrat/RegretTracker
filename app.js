const STORAGE_KEY = "regret-ledger.entries";
const categories = ["Purchase", "Relationship", "Career", "Food", "Other"];

const state = {
  entries: [],
  currentCheckInId: null,
};

const viewTitles = {
  dashboard: "Dashboard",
  add: "Add Regret Entry",
  insights: "Insights",
};

const qs = (selector) => document.querySelector(selector);
const qsa = (selector) => [...document.querySelectorAll(selector)];

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function dateOffsetISO(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function loadEntries() {
  const saved = localStorage.getItem(STORAGE_KEY);
  state.entries = saved ? JSON.parse(saved) : [];
}

function saveEntries() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.entries));
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${value}T12:00:00`));
}

function daysUntil(value) {
  const today = new Date(`${todayISO()}T00:00:00`);
  const target = new Date(`${value}T00:00:00`);
  return Math.ceil((target - today) / 86400000);
}

function entryStatus(entry) {
  if (entry.checkedInAt) return "reflected";
  const days = daysUntil(entry.checkInDate);
  if (days < 0) return "overdue";
  if (days === 0) return "due today";
  return `${days} day${days === 1 ? "" : "s"}`;
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function completedEntries() {
  return state.entries.filter((entry) => entry.checkedInAt);
}

function regretScore() {
  const checked = completedEntries();
  if (!checked.length) return 0;
  const regretted = checked.filter((entry) => Number(entry.regretLevel) >= 4).length;
  return Math.round((regretted / checked.length) * 100);
}

function switchView(viewName) {
  qsa(".view").forEach((view) => view.classList.remove("active-view"));
  qs(`#${viewName}View`).classList.add("active-view");
  qs("#viewTitle").textContent = viewTitles[viewName];
  qsa(".nav-tab").forEach((button) => button.classList.toggle("active", button.dataset.view === viewName));
  if (viewName === "insights") renderInsights();
}

function renderStats() {
  const pending = state.entries.filter((entry) => !entry.checkedInAt);
  const due = pending.filter((entry) => daysUntil(entry.checkInDate) <= 0);
  const checked = completedEntries();
  const avgAnxiety = Math.round(average(state.entries.map((entry) => Number(entry.anxiety))) * 10) / 10;
  const avgRegret = Math.round(average(checked.map((entry) => Number(entry.regretLevel))) * 10) / 10;

  const stats = [
    ["Pending", pending.length],
    ["Due now", due.length],
    ["Regret score", `${regretScore()}%`],
    ["Avg anxiety / regret", checked.length ? `${avgAnxiety || 0} / ${avgRegret}` : `${avgAnxiety || 0} / -`],
  ];

  qs("#statsGrid").innerHTML = stats.map(([label, value]) => `
    <article class="stat-card">
      <span>${label}</span>
      <strong>${value}</strong>
    </article>
  `).join("");
}

function renderEntryCard(entry, mode = "recent") {
  const status = entryStatus(entry);
  const statusClass = entry.checkedInAt ? "done" : daysUntil(entry.checkInDate) <= 0 ? "hot" : "";
  const iconColors = categoryGradient(entry.category);
  const action = !entry.checkedInAt
    ? `<button class="primary-button checkin-button" data-id="${entry.id}" type="button">Check in</button>`
    : `<span class="chip done">Regret ${entry.regretLevel}/5</span>`;

  return `
    <article class="entry-card" style="--icon-start: ${iconColors[0]}; --icon-end: ${iconColors[1]};">
      <span class="entry-icon" aria-hidden="true">${categoryIcon(entry.category)}</span>
      <div class="entry-main">
        <div>
          <h4>${escapeHTML(entry.title)}</h4>
          ${entry.description ? `<p class="muted">${escapeHTML(entry.description)}</p>` : ""}
        </div>
        <div class="entry-meta">
          <span class="chip">${entry.category}</span>
          <span class="chip">Anxiety ${entry.anxiety}/10</span>
          <span class="chip ${statusClass}">${status}</span>
          <span class="chip">Check ${formatDate(entry.checkInDate)}</span>
        </div>
        ${entry.reflection ? `<p>${escapeHTML(entry.reflection)}</p>` : ""}
      </div>
      <div class="entry-actions">${action}</div>
    </article>
  `;
}

function renderDashboard() {
  renderStats();
  const pending = state.entries
    .filter((entry) => !entry.checkedInAt)
    .sort((a, b) => a.checkInDate.localeCompare(b.checkInDate));
  const recent = [...state.entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);

  qs("#pendingCount").textContent = pending.length;
  qs("#pendingList").innerHTML = pending.length
    ? pending.map((entry) => renderEntryCard(entry, "pending")).join("")
    : `<div class="empty-state">No pending check-ins yet.</div>`;
  qs("#recentList").innerHTML = recent.length
    ? recent.map((entry) => renderEntryCard(entry, "recent")).join("")
    : `<div class="empty-state">Your second-guesses will appear here.</div>`;
}

function renderBarChart(container, rows, valueFormatter = (value) => value.toFixed(1)) {
  const max = Math.max(5, ...rows.map((row) => row.value));
  container.innerHTML = rows.length
    ? rows.map((row) => `
      <div class="bar-row">
        <strong>${row.label}</strong>
        <div class="bar-track" aria-hidden="true">
          <div class="bar-fill" style="width: ${(row.value / max) * 100}%"></div>
        </div>
        <span class="muted">${valueFormatter(row.value)}</span>
      </div>
    `).join("")
    : `<div class="empty-state">Complete a check-in to see this chart.</div>`;
}

function renderInsights() {
  const checked = completedEntries();
  const categoryRows = categories
    .map((category) => {
      const group = checked.filter((entry) => entry.category === category);
      return { label: category, value: average(group.map((entry) => Number(entry.regretLevel))), count: group.length };
    })
    .filter((row) => row.count);

  const timeBuckets = [
    ["Morning", 5, 11],
    ["Afternoon", 12, 16],
    ["Evening", 17, 21],
    ["Late night", 22, 4],
  ].map(([label, start, end]) => {
    const group = checked.filter((entry) => {
      const hour = new Date(entry.createdAt).getHours();
      return start <= end ? hour >= start && hour <= end : hour >= start || hour <= end;
    });
    return { label, value: average(group.map((entry) => Number(entry.regretLevel))), count: group.length };
  }).filter((row) => row.count);

  renderBarChart(qs("#categoryChart"), categoryRows);
  renderBarChart(qs("#timeChart"), timeBuckets);

  const worstCategory = [...categoryRows].sort((a, b) => b.value - a.value)[0];
  qs("#categoryInsightLabel").textContent = worstCategory ? `${worstCategory.label} runs hottest` : "";

  const worstTime = [...timeBuckets].sort((a, b) => b.value - a.value)[0];
  qs("#timeInsightLabel").textContent = worstTime ? `${worstTime.label} decisions sting most` : "";

  drawScatter(checked);
}

function drawScatter(entries) {
  const canvas = qs("#scatterChart");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(600, Math.floor(rect.width * dpr));
  canvas.height = Math.floor(360 * dpr);
  ctx.scale(dpr, dpr);

  const width = canvas.width / dpr;
  const height = canvas.height / dpr;
  const pad = 42;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = "#dfe4de";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, pad);
  ctx.lineTo(pad, height - pad);
  ctx.lineTo(width - pad, height - pad);
  ctx.stroke();

  ctx.fillStyle = "#6b716d";
  ctx.font = "12px system-ui";
  ctx.fillText("Regret", 8, pad);
  ctx.fillText("Anxiety", width - 88, height - 12);

  if (!entries.length) {
    ctx.fillStyle = "#6b716d";
    ctx.textAlign = "center";
    ctx.fillText("Complete a check-in to see correlation.", width / 2, height / 2);
    qs("#correlationLabel").textContent = "";
    return;
  }

  entries.forEach((entry) => {
    const x = pad + ((Number(entry.anxiety) - 1) / 9) * (width - pad * 2);
    const y = height - pad - ((Number(entry.regretLevel) - 1) / 4) * (height - pad * 2);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = categoryColor(entry.category);
    ctx.fill();
    ctx.strokeStyle = "rgba(29, 33, 31, 0.18)";
    ctx.stroke();
  });

  qs("#correlationLabel").textContent = correlationText(entries);
}

function categoryColor(category) {
  return {
    Purchase: "#d4634a",
    Relationship: "#8d5fbf",
    Career: "#3d6b93",
    Food: "#c98c2e",
    Other: "#356859",
  }[category];
}

function categoryGradient(category) {
  return {
    Purchase: ["#7e8bff", "#343dff"],
    Relationship: ["#ff83c2", "#7331a8"],
    Career: ["#ffc24d", "#a45a12"],
    Food: ["#4ef3d0", "#0b7a8d"],
    Other: ["#84b7ff", "#245893"],
  }[category] || ["#60cfff", "#3156ff"];
}

function categoryIcon(category) {
  return {
    Purchase: "P",
    Relationship: "R",
    Career: "C",
    Food: "F",
    Other: "O",
  }[category] || "?";
}

function correlationText(entries) {
  if (entries.length < 2) return "Need 2+ reflections";
  const xs = entries.map((entry) => Number(entry.anxiety));
  const ys = entries.map((entry) => Number(entry.regretLevel));
  const xAvg = average(xs);
  const yAvg = average(ys);
  const numerator = xs.reduce((sum, x, index) => sum + (x - xAvg) * (ys[index] - yAvg), 0);
  const xDenom = Math.sqrt(xs.reduce((sum, x) => sum + (x - xAvg) ** 2, 0));
  const yDenom = Math.sqrt(ys.reduce((sum, y) => sum + (y - yAvg) ** 2, 0));
  const r = xDenom && yDenom ? numerator / (xDenom * yDenom) : 0;
  if (r > 0.45) return "Anxiety is predicting regret";
  if (r < -0.25) return "Anxiety may be over-warning";
  return "Weak correlation so far";
}

function openCheckIn(id) {
  const entry = state.entries.find((item) => item.id === id);
  if (!entry) return;
  state.currentCheckInId = id;
  qs("#checkInTitle").textContent = `How do you feel about "${entry.title}" now?`;
  qs("#checkInDescription").textContent = entry.description || `${entry.category} decision logged ${formatDate(entry.createdAt.slice(0, 10))}`;
  qs("#regretLevel").value = entry.regretLevel || 3;
  qs("#regretOutput").textContent = qs("#regretLevel").value;
  qs("#reflection").value = entry.reflection || "";
  qs("#checkInDialog").showModal();
}

function addEntry(formData) {
  state.entries.unshift({
    id: crypto.randomUUID(),
    title: formData.get("title").trim(),
    description: formData.get("description").trim(),
    category: formData.get("category"),
    anxiety: Number(formData.get("anxiety")),
    checkInDate: formData.get("checkInDate"),
    createdAt: new Date().toISOString(),
    checkedInAt: null,
    regretLevel: null,
    reflection: "",
  });
  saveEntries();
  renderDashboard();
  switchView("dashboard");
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[character]));
}

function loadSampleData() {
  const sample = [
    ["Late-night headphones", "Impulse purchase after reading three reviews.", "Purchase", 8, -8, 4, "Useful, but I paid more than I needed to."],
    ["Skipped the team dinner", "Stayed home to recharge before a big workday.", "Relationship", 6, -3, 1, "No regret. I needed the quiet."],
    ["Accepted freelance rush job", "Good money, tight deadline.", "Career", 7, -15, 5, "Burned the weekend and it was not worth it."],
    ["Ordered spicy ramen", "Looked amazing. Felt risky.", "Food", 5, -1, 3, "Great in the moment, questionable later."],
    ["Said no to weekend trip", "Worried I would miss out.", "Relationship", 4, 10, null, ""],
    ["Bought annual software plan", "Discounted but maybe unnecessary.", "Purchase", 7, 30, null, ""],
  ];

  state.entries = sample.map(([title, description, category, anxiety, checkOffset, regretLevel, reflection], index) => {
    const created = new Date();
    created.setDate(created.getDate() - (index * 4 + 1));
    created.setHours([23, 9, 15, 20, 18, 11][index], 12, 0, 0);
    return {
      id: crypto.randomUUID(),
      title,
      description,
      category,
      anxiety,
      checkInDate: dateOffsetISO(checkOffset),
      createdAt: created.toISOString(),
      checkedInAt: regretLevel ? new Date().toISOString() : null,
      regretLevel,
      reflection,
    };
  });
  saveEntries();
  renderDashboard();
  renderInsights();
}

function bindEvents() {
  qsa("[data-view]").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view));
  });

  qs("#anxiety").addEventListener("input", (event) => {
    qs("#anxietyOutput").textContent = event.target.value;
  });

  qs("#regretLevel").addEventListener("input", (event) => {
    qs("#regretOutput").textContent = event.target.value;
  });

  qsa(".preset-dates button").forEach((button) => {
    button.addEventListener("click", () => {
      qs("#checkInDate").value = dateOffsetISO(Number(button.dataset.offset));
    });
  });

  qs("#entryForm").addEventListener("submit", (event) => {
    event.preventDefault();
    addEntry(new FormData(event.target));
    event.target.reset();
    qs("#anxiety").value = 5;
    qs("#anxietyOutput").textContent = "5";
    qs("#checkInDate").value = dateOffsetISO(7);
  });

  document.body.addEventListener("click", (event) => {
    const button = event.target.closest(".checkin-button");
    if (button) openCheckIn(button.dataset.id);
  });

  qs("#checkInForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const entry = state.entries.find((item) => item.id === state.currentCheckInId);
    if (!entry) return;
    entry.checkedInAt = new Date().toISOString();
    entry.regretLevel = Number(qs("#regretLevel").value);
    entry.reflection = qs("#reflection").value.trim();
    saveEntries();
    qs("#checkInDialog").close();
    renderDashboard();
    renderInsights();
  });

  qs("#cancelCheckIn").addEventListener("click", () => qs("#checkInDialog").close());
  qs("#seedButton").addEventListener("click", loadSampleData);
  window.addEventListener("resize", () => {
    if (qs("#insightsView").classList.contains("active-view")) renderInsights();
  });
}

function init() {
  qs("#checkInDate").value = dateOffsetISO(7);
  loadEntries();
  bindEvents();
  renderDashboard();
}

init();
