import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Firebase Console の「プロジェクトの設定 > マイアプリ > SDK の設定と構成」から貼り付け
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAfz-gZyJPup0Zf3kBnK5VFp-KCPb33At4",
  authDomain: "sepaktakraw-circle-94ddc.firebaseapp.com",
  projectId: "sepaktakraw-circle-94ddc",
  storageBucket: "sepaktakraw-circle-94ddc.firebasestorage.app",
  messagingSenderId: "146647634959",
  appId: "1:146647634959:web:d0aa3bccd195241a20ff7a",
  measurementId: "G-VDJ31YCMSZ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

const STORAGE_KEY = "sepaktakraw_circle_app_v1";
const PRESETS_KEY = "sepaktakraw_presets_v1";

const DEFAULT_PRESETS = {
  places: ["第1体育館", "市民アリーナ", "武道館"],
  combos: [
    { label: "土曜昼 13-17", start: "13:00", end: "17:00", place: "第1体育館" },
    { label: "水曜夜 18-21", start: "18:00", end: "21:00", place: "市民アリーナ" }
  ]
};

const DEFAULT_STATE = {
  events: {
    "2026-12-02": { start: "18:00", end: "21:00", place: "市民アリーナ", responses: { 部長: "〇", 佐藤: "〇", 鈴木: "〇", 高橋: "〇", 伊藤: "〇", 渡辺: "〇" } },
    "2026-12-05": { start: "13:00", end: "17:00", place: "第1体育館", responses: { 部長: "〇", 佐藤: "〇", 鈴木: "〇", 高橋: "〇", 伊藤: "〇", 渡辺: "〇", 山本: "〇", 中村: "〇" } },
    "2026-12-19": { start: "13:00", end: "17:00", place: "第1体育館", responses: { 部長: "〇", 佐藤: "〇", 鈴木: "〇", 高橋: "〇", 伊藤: "〇" } },
    "2026-12-26": { start: "13:00", end: "17:00", place: "第1体育館", responses: { 部長: "〇", 佐藤: "〇", 鈴木: "〇", 高橋: "〇", 伊藤: "〇", 渡辺: "〇", 山本: "〇" } }
  },
  posts: [
    { id: "p1", author: "部長", time: "12/15 15:00", body: "今週土曜の練習はネットを2面張ります！" }
  ]
};

const TAP_GUIDES = {
  normal: "通常タップ：予定ありを再タップで 〇→△→×→解除。空き日タップで追加シート。",
  add: "追加タップ：カレンダーの日付をタップすると練習日の登録シートが開きます。",
  "bulk-ok": "まとめて 〇：練習日をタップすると、その日の回答を 〇 にします。",
  "bulk-maybe": "まとめて △：練習日をタップすると、その日の回答を △ にします。",
  "bulk-no": "まとめて ×：練習日をタップすると、その日の回答を × にします。"
};

let db = null;
let useCloud = false;
let state = loadLocalState();
let presets = loadPresets();
let viewMode = "month";
let tapMode = "normal";
let cursorDate = new Date(2026, 11, 29);
let selectedDate = "2026-12-26";

const myNameInput = document.getElementById("my-name-input");
const syncStatusEl = document.getElementById("sync-status");
const sheetEl = document.getElementById("event-sheet");
myNameInput.value = localStorage.getItem("sepaktakraw_my_name") || "自分";

function formatShortTime(t) {
  if (!t) return "";
  const [h, m] = t.split(":");
  const hour = String(Number(h));
  return m && m !== "00" ? `${hour}:${m}` : hour;
}

function formatShortRange(start, end) {
  return `${formatShortTime(start)}-${formatShortTime(end)}`;
}

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : structuredClone(DEFAULT_STATE);
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveLocalState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadPresets() {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return structuredClone(DEFAULT_PRESETS);
    const parsed = JSON.parse(raw);
    return {
      places: Array.isArray(parsed.places) ? parsed.places : structuredClone(DEFAULT_PRESETS.places),
      combos: Array.isArray(parsed.combos) ? parsed.combos : structuredClone(DEFAULT_PRESETS.combos)
    };
  } catch {
    return structuredClone(DEFAULT_PRESETS);
  }
}

function savePresets() {
  localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
}

function toDateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getOkMembers(ev) {
  return Object.entries(ev.responses || {})
    .filter(([, v]) => v === "〇")
    .map(([k]) => k);
}

function initCloud() {
  if (!FIREBASE_CONFIG || !FIREBASE_CONFIG.projectId) return;
  try {
    const app = initializeApp(FIREBASE_CONFIG);
    db = getFirestore(app);
    useCloud = true;
    syncStatusEl.textContent = "共有中";

    onSnapshot(collection(db, "events"), (snap) => {
      const nextEvents = {};
      snap.forEach((d) => { nextEvents[d.id] = d.data(); });
      if (Object.keys(nextEvents).length > 0) {
        state.events = nextEvents;
        renderAll();
      }
    });

    const q = query(collection(db, "posts"), orderBy("createdAt", "desc"));
    onSnapshot(q, (snap) => {
      state.posts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderPosts();
    });
  } catch {
    useCloud = false;
    syncStatusEl.textContent = "ローカル";
  }
}

async function saveEvent(dateKey, ev) {
  state.events[dateKey] = ev;
  saveLocalState();
  if (useCloud && db) {
    await setDoc(doc(db, "events", dateKey), ev);
  }
}

async function removeEvent(dateKey) {
  delete state.events[dateKey];
  saveLocalState();
  if (useCloud && db) {
    await deleteDoc(doc(db, "events", dateKey));
  }
}

async function addBoardPost(author, body) {
  const now = new Date();
  const time = `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  if (useCloud && db) {
    await addDoc(collection(db, "posts"), { author, time, body, createdAt: Date.now() });
  } else {
    state.posts.unshift({ id: String(Date.now()), author, time, body });
    saveLocalState();
    renderPosts();
  }
}

function getCalendarDates() {
  const dates = [];
  if (viewMode === "week") {
    const start = new Date(cursorDate);
    start.setDate(cursorDate.getDate() - cursorDate.getDay());
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      dates.push({ date: d, inMonth: true });
    }
    return dates;
  }
  const y = cursorDate.getFullYear();
  const m = cursorDate.getMonth();
  const firstDay = new Date(y, m, 1);
  const lastDay = new Date(y, m + 1, 0);
  for (let i = 0; i < firstDay.getDay(); i++) {
    const d = new Date(y, m, -(firstDay.getDay() - 1 - i));
    dates.push({ date: d, inMonth: false });
  }
  for (let day = 1; day <= lastDay.getDate(); day++) {
    dates.push({ date: new Date(y, m, day), inMonth: true });
  }
  while (dates.length % 7 !== 0) {
    const nextIdx = dates.length - firstDay.getDay() + 1;
    dates.push({ date: new Date(y, m, nextIdx), inMonth: false });
  }
  return dates;
}

function renderPresets() {
  const comboBox = document.getElementById("combo-presets");
  const placeBox = document.getElementById("place-presets");
  const manageList = document.getElementById("place-manage-list");
  const comboManageList = document.getElementById("combo-manage-list");

  comboBox.innerHTML = presets.combos.map((c, idx) => `
    <button type="button" class="preset-chip combo-chip" data-idx="${idx}">
      ${escapeHtml(c.label || `${c.place} ${formatShortRange(c.start, c.end)}`)}
    </button>
  `).join("");

  placeBox.innerHTML = presets.places.map((p) => `
    <button type="button" class="preset-chip place-chip" data-place="${escapeHtml(p)}">${escapeHtml(p)}</button>
  `).join("");

  manageList.innerHTML = presets.places.length
    ? presets.places.map((p, idx) => `
        <div class="manage-row" data-idx="${idx}">
          <input type="text" class="place-rename-input" value="${escapeHtml(p)}">
          <button type="button" class="mini-btn rename-place-btn">変更</button>
          <button type="button" class="mini-btn danger del-place-btn">削除</button>
        </div>
      `).join("")
    : `<div class="hint">場所プリセットはありません</div>`;

  if (comboManageList) {
    comboManageList.innerHTML = presets.combos.length
      ? presets.combos.map((c, idx) => `
          <div class="manage-row" data-idx="${idx}">
            <span class="combo-manage-label">${escapeHtml(c.label || `${c.place} ${formatShortRange(c.start, c.end)}`)}</span>
            <button type="button" class="mini-btn danger del-combo-btn">削除</button>
          </div>
        `).join("")
      : `<div class="hint">時間＋場所プリセットはありません</div>`;
  }

  comboBox.querySelectorAll(".combo-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = presets.combos[Number(btn.dataset.idx)];
      if (!c) return;
      document.getElementById("sheet-start").value = c.start;
      document.getElementById("sheet-end").value = c.end;
      document.getElementById("sheet-place").value = c.place;
    });
  });

  placeBox.querySelectorAll(".place-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("sheet-place").value = btn.dataset.place;
    });
  });

  manageList.querySelectorAll(".manage-row").forEach((row) => {
    const idx = Number(row.dataset.idx);
    row.querySelector(".rename-place-btn")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const nextName = row.querySelector(".place-rename-input").value.trim();
      if (!nextName) return;
      presets.places[idx] = nextName;
      savePresets();
      renderPresets();
    });
    row.querySelector(".del-place-btn")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      presets.places.splice(idx, 1);
      savePresets();
      renderPresets();
    });
  });

  comboManageList?.querySelectorAll(".manage-row").forEach((row) => {
    const idx = Number(row.dataset.idx);
    row.querySelector(".del-combo-btn")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      presets.combos.splice(idx, 1);
      savePresets();
      renderPresets();
    });
  });
}

function openSheet(dateKey) {
  const ev = state.events[dateKey];
  document.getElementById("sheet-title").textContent = ev ? `${dateKey} の練習を編集` : `${dateKey} に練習を追加`;
  document.getElementById("sheet-date").value = dateKey;
  document.getElementById("sheet-start").value = ev?.start || presets.combos[0]?.start || "13:00";
  document.getElementById("sheet-end").value = ev?.end || presets.combos[0]?.end || "17:00";
  document.getElementById("sheet-place").value = ev?.place || presets.places[0] || "第1体育館";
  document.getElementById("delete-event-btn").classList.toggle("hidden", !ev);
  renderPresets();
  sheetEl.classList.remove("hidden");
}

function closeSheet() {
  sheetEl.classList.add("hidden");
}

async function setResponse(dateKey, choice) {
  const ev = state.events[dateKey];
  if (!ev) return;
  const me = (myNameInput.value || "自分").trim();
  ev.responses = ev.responses || {};
  if (choice === null) delete ev.responses[me];
  else ev.responses[me] = choice;
  await saveEvent(dateKey, ev);
}

function nextChoice(current) {
  if (!current) return "〇";
  if (current === "〇") return "△";
  if (current === "△") return "×";
  return null;
}

function renderCalendar() {
  const grid = document.getElementById("calendar-grid");
  const label = document.getElementById("period-label");
  const y = cursorDate.getFullYear();
  const m = cursorDate.getMonth() + 1;
  label.textContent = viewMode === "month" ? `${y}年 ${m}月` : `${y}年 ${m}月 週表示`;
  grid.classList.toggle("week-mode", viewMode === "week");

  const todayKey = toDateKey(new Date());
  const me = (myNameInput.value || "自分").trim();
  const cells = getCalendarDates();
  grid.innerHTML = "";

  cells.forEach(({ date, inMonth }) => {
    const key = toDateKey(date);
    const ev = state.events[key];
    const el = document.createElement("div");
    el.className = "day";
    if (!inMonth) el.classList.add("other-month");
    if (key === todayKey) el.classList.add("today");
    if (date.getDay() === 0) el.classList.add("sun");
    if (date.getDay() === 6) el.classList.add("sat");
    if (ev) el.classList.add("has-event");
    if (key === selectedDate) el.classList.add("selected");

    el.innerHTML = `<span>${date.getDate()}</span>`;
    if (ev) {
      const okMembers = getOkMembers(ev);
      const myAns = ev.responses?.[me] || "";
      el.innerHTML += `
        <span class="day-place">${escapeHtml(ev.place)}</span>
        <span class="day-time">${escapeHtml(formatShortRange(ev.start, ev.end))}</span>
        <span class="day-count">〇${okMembers.length}</span>
        ${myAns ? `<span class="day-my">自:${myAns}</span>` : ""}
      `;
      if (viewMode === "week") {
        const rows = okMembers.length
          ? okMembers.map((name) => `<div class="day-member-row">${escapeHtml(name)}</div>`).join("")
          : `<div class="day-member-row">なし</div>`;
        el.innerHTML += `<div class="day-member-list">${rows}</div>`;
      }
    }

    el.addEventListener("click", async () => {
      const wasSelected = selectedDate === key;
      selectedDate = key;

      if (tapMode === "add") {
        openSheet(key);
        renderAll();
        return;
      }
      if (tapMode === "bulk-ok" && ev) {
        await setResponse(key, "〇");
        renderAll();
        return;
      }
      if (tapMode === "bulk-maybe" && ev) {
        await setResponse(key, "△");
        renderAll();
        return;
      }
      if (tapMode === "bulk-no" && ev) {
        await setResponse(key, "×");
        renderAll();
        return;
      }

      if (wasSelected && ev) {
        const current = ev.responses?.[me] || null;
        await setResponse(key, nextChoice(current));
      } else if (!ev) {
        openSheet(key);
      }
      renderAll();
    });

    grid.appendChild(el);
  });
}

function renderPosts() {
  const list = document.getElementById("post-list");
  list.innerHTML = state.posts.map((p) => `
    <div class="post-item">
      <div class="post-meta">
        <span class="post-author">${escapeHtml(p.author)}</span>
        <span class="post-time">${escapeHtml(p.time)}</span>
      </div>
      <p class="post-body">${escapeHtml(p.body)}</p>
    </div>
  `).join("");
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderAll() {
  renderCalendar();
  renderPosts();
}

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.target).classList.add("active");
  });
});

document.querySelectorAll(".tap-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    tapMode = chip.dataset.tapMode;
    document.querySelectorAll(".tap-chip").forEach((c) => c.classList.toggle("active", c === chip));
    document.getElementById("tap-guide").textContent = TAP_GUIDES[tapMode];
  });
});

document.getElementById("mode-month").addEventListener("click", () => {
  viewMode = "month";
  document.getElementById("mode-month").classList.add("active");
  document.getElementById("mode-week").classList.remove("active");
  renderCalendar();
});

document.getElementById("mode-week").addEventListener("click", () => {
  viewMode = "week";
  document.getElementById("mode-week").classList.add("active");
  document.getElementById("mode-month").classList.remove("active");
  renderCalendar();
});

document.getElementById("prev-btn").addEventListener("click", () => {
  if (viewMode === "month") cursorDate.setMonth(cursorDate.getMonth() - 1);
  else cursorDate.setDate(cursorDate.getDate() - 7);
  renderCalendar();
});

document.getElementById("next-btn").addEventListener("click", () => {
  if (viewMode === "month") cursorDate.setMonth(cursorDate.getMonth() + 1);
  else cursorDate.setDate(cursorDate.getDate() + 7);
  renderCalendar();
});

myNameInput.addEventListener("change", () => {
  const name = (myNameInput.value || "自分").trim();
  localStorage.setItem("sepaktakraw_my_name", name);
  renderAll();
});

document.getElementById("add-place-btn").addEventListener("click", () => {
  const input = document.getElementById("new-place-name");
  const name = input.value.trim();
  if (!name) return;
  if (!presets.places.includes(name)) {
    presets.places.push(name);
    savePresets();
  }
  document.getElementById("sheet-place").value = name;
  input.value = "";
  renderPresets();
});

document.getElementById("save-combo-preset-btn").addEventListener("click", () => {
  const start = document.getElementById("sheet-start").value;
  const end = document.getElementById("sheet-end").value;
  const place = document.getElementById("sheet-place").value.trim();
  if (!start || !end || !place) return;
  const label = `${place} ${formatShortRange(start, end)}`;
  const exists = presets.combos.some((c) => c.start === start && c.end === end && c.place === place);
  if (!exists) {
    presets.combos.push({ label, start, end, place });
    savePresets();
  }
  if (!presets.places.includes(place)) {
    presets.places.push(place);
    savePresets();
  }
  renderPresets();
});

document.getElementById("delete-event-btn").addEventListener("click", async () => {
  const key = document.getElementById("sheet-date").value || selectedDate;
  await removeEvent(key);
  closeSheet();
  renderAll();
});

document.getElementById("sheet-cancel").addEventListener("click", closeSheet);
sheetEl.addEventListener("click", (e) => {
  if (e.target === sheetEl) closeSheet();
});

document.getElementById("sheet-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dateKey = document.getElementById("sheet-date").value;
  const start = document.getElementById("sheet-start").value;
  const end = document.getElementById("sheet-end").value;
  const place = document.getElementById("sheet-place").value.trim();
  if (!dateKey || !place) return;
  const prev = state.events[dateKey] || { responses: {} };
  await saveEvent(dateKey, { start, end, place, responses: prev.responses || {} });
  if (!presets.places.includes(place)) {
    presets.places.push(place);
    savePresets();
  }
  selectedDate = dateKey;
  cursorDate = new Date(`${dateKey}T00:00:00`);
  closeSheet();
  renderAll();
});

document.getElementById("post-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const author = (document.getElementById("post-name").value || myNameInput.value || "匿名").trim();
  const textEl = document.getElementById("post-text");
  const body = textEl.value.trim();
  if (!body) return;
  await addBoardPost(author, body);
  textEl.value = "";
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

initCloud();
renderAll();