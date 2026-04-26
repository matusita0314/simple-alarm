const STORAGE_KEY = "simple-alarm.alarms.v2";
const THEME_KEY = "simple-alarm.theme";
const SNOOZE_MINUTES = 5;
const DAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

const clockEl = document.getElementById("current-time");
const secondsEl = document.getElementById("current-seconds");
const dateEl = document.getElementById("current-date");
const inputEl = document.getElementById("alarm-input");
const labelEl = document.getElementById("alarm-label");
const dayPickerEl = document.getElementById("day-picker");
const addBtn = document.getElementById("add-btn");
const listEl = document.getElementById("alarm-list");
const countBadgeEl = document.getElementById("alarm-count");
const nextAlarmEl = document.getElementById("next-alarm");
const nextAlarmTextEl = document.getElementById("next-alarm-text");
const ringingEl = document.getElementById("ringing");
const ringingTextEl = document.getElementById("ringing-text");
const ringingTimeEl = document.getElementById("ringing-time");
const stopBtn = document.getElementById("stop-btn");
const snoozeBtn = document.getElementById("snooze-btn");
const themeToggleBtn = document.getElementById("theme-toggle");
const notifyBtn = document.getElementById("notify-btn");

let alarms = loadAlarms();
let selectedDays = new Set();
let lastTriggerKey = "";
let audioCtx = null;
let beepTimer = null;
let activeAlarm = null;
let nextAlarmTimer = null;

function loadAlarms() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
    const legacy = localStorage.getItem("simple-alarm.alarms");
    if (legacy) {
      const old = JSON.parse(legacy);
      return old.map((a) => ({ ...a, days: [] }));
    }
    return [];
  } catch {
    return [];
  }
}

function saveAlarms() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(alarms));
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function formatHM(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDate(date) {
  const w = DAY_LABELS[date.getDay()];
  return `${date.getFullYear()}年 ${date.getMonth() + 1}月${date.getDate()}日 (${w})`;
}

function timeToMinutes(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function nextOccurrence(alarm, from) {
  const target = timeToMinutes(alarm.time);
  const fromDay = from.getDay();
  const fromMin = from.getHours() * 60 + from.getMinutes() + from.getSeconds() / 60;
  const days = alarm.days && alarm.days.length ? alarm.days : null;

  for (let offset = 0; offset < 8; offset++) {
    const day = (fromDay + offset) % 7;
    if (days && !days.includes(day)) continue;
    if (offset === 0 && target <= fromMin) continue;
    const d = new Date(from);
    d.setDate(d.getDate() + offset);
    const [h, m] = alarm.time.split(":").map(Number);
    d.setHours(h, m, 0, 0);
    return d;
  }
  return null;
}

function findNextAlarm(now) {
  let best = null;
  for (const alarm of alarms) {
    if (!alarm.enabled) continue;
    const next = nextOccurrence(alarm, now);
    if (next && (!best || next < best.when)) {
      best = { alarm, when: next };
    }
  }
  return best;
}

function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (d > 0) return `${d}日 ${h}時間後`;
  if (h > 0) return `${h}時間 ${m}分後`;
  if (m > 0) return `${m}分後`;
  return `まもなく`;
}

function updateNextAlarm() {
  const now = new Date();
  const next = findNextAlarm(now);
  if (!next) {
    nextAlarmEl.classList.add("idle");
    nextAlarmTextEl.textContent = "アラーム未設定";
    return;
  }
  nextAlarmEl.classList.remove("idle");
  const label = next.alarm.label ? `「${next.alarm.label}」` : "";
  const countdown = formatCountdown(next.when - now);
  nextAlarmTextEl.textContent = `次は ${next.alarm.time} ${label}（${countdown}）`;
}

function renderDayTags(days) {
  const wrap = document.createElement("span");
  wrap.className = "alarm-days";
  if (!days || days.length === 0) {
    const tag = document.createElement("span");
    tag.className = "alarm-day-tag";
    tag.textContent = "毎日";
    wrap.appendChild(tag);
    return wrap;
  }
  if (days.length === 7) {
    const tag = document.createElement("span");
    tag.className = "alarm-day-tag active";
    tag.textContent = "毎日";
    wrap.appendChild(tag);
    return wrap;
  }
  const isWeekday = days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d));
  const isWeekend = days.length === 2 && days.includes(0) && days.includes(6);
  if (isWeekday) {
    const tag = document.createElement("span");
    tag.className = "alarm-day-tag active";
    tag.textContent = "平日";
    wrap.appendChild(tag);
    return wrap;
  }
  if (isWeekend) {
    const tag = document.createElement("span");
    tag.className = "alarm-day-tag active";
    tag.textContent = "週末";
    wrap.appendChild(tag);
    return wrap;
  }
  for (let i = 0; i < 7; i++) {
    const tag = document.createElement("span");
    tag.className = "alarm-day-tag" + (days.includes(i) ? " active" : "");
    tag.textContent = DAY_LABELS[i];
    wrap.appendChild(tag);
  }
  return wrap;
}

function render() {
  listEl.innerHTML = "";
  countBadgeEl.textContent = String(alarms.length);

  if (alarms.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.innerHTML = `
      <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="13" r="8"></circle>
        <path d="M12 9v4l2.5 2.5"></path>
      </svg>
      まだアラームがありません<br/>上のフォームから追加してください
    `;
    listEl.appendChild(empty);
    return;
  }

  alarms
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time))
    .forEach((alarm) => {
      const item = document.createElement("li");
      item.className = "alarm-item" + (alarm.enabled ? "" : " disabled");

      const info = document.createElement("div");
      info.className = "alarm-info";

      const time = document.createElement("span");
      time.className = "alarm-time";
      time.textContent = alarm.time;

      const meta = document.createElement("div");
      meta.className = "alarm-meta";
      if (alarm.label) {
        const labelSpan = document.createElement("span");
        labelSpan.className = "alarm-label-text";
        labelSpan.textContent = alarm.label;
        meta.appendChild(labelSpan);
      }
      meta.appendChild(renderDayTags(alarm.days));

      info.append(time, meta);

      const toggle = document.createElement("button");
      toggle.className = "alarm-toggle" + (alarm.enabled ? " on" : "");
      toggle.setAttribute("aria-label", alarm.enabled ? "無効化" : "有効化");
      toggle.addEventListener("click", () => {
        alarm.enabled = !alarm.enabled;
        saveAlarms();
        render();
        updateNextAlarm();
      });

      const del = document.createElement("button");
      del.className = "alarm-delete";
      del.setAttribute("aria-label", "削除");
      del.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
        </svg>
      `;
      del.addEventListener("click", () => {
        alarms = alarms.filter((a) => a.id !== alarm.id);
        saveAlarms();
        render();
        updateNextAlarm();
      });

      item.append(info, toggle, del);
      listEl.appendChild(item);
    });
}

function addAlarm() {
  const time = inputEl.value;
  if (!time) {
    inputEl.focus();
    return;
  }
  alarms.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    time,
    label: labelEl.value.trim(),
    enabled: true,
    days: Array.from(selectedDays).sort((a, b) => a - b),
  });
  saveAlarms();
  inputEl.value = "";
  labelEl.value = "";
  selectedDays.clear();
  dayPickerEl.querySelectorAll(".day").forEach((b) => b.classList.remove("active"));
  render();
  updateNextAlarm();
}

function startBeep() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  const beep = () => {
    const now = audioCtx.currentTime;
    [880, 1175].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = now + i * 0.18;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.25, start + 0.02);
      gain.gain.linearRampToValueAtTime(0, start + 0.32);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.34);
    });
  };
  beep();
  beepTimer = setInterval(beep, 1000);
}

function stopBeep() {
  if (beepTimer) {
    clearInterval(beepTimer);
    beepTimer = null;
  }
}

function notify(alarm) {
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(alarm.label || "アラーム", {
        body: `${alarm.time} のアラームです`,
        silent: false,
      });
    } catch {
      /* ignore */
    }
  }
}

function trigger(alarm) {
  activeAlarm = alarm;
  ringingTextEl.textContent = alarm.label || "アラーム";
  ringingTimeEl.textContent = alarm.time;
  ringingEl.classList.remove("hidden");
  startBeep();
  notify(alarm);
  if ("vibrate" in navigator) navigator.vibrate([300, 200, 300, 200, 300]);
}

function dismiss() {
  ringingEl.classList.add("hidden");
  stopBeep();
  if (activeAlarm && activeAlarm.snooze) {
    alarms = alarms.filter((a) => a.id !== activeAlarm.id);
    saveAlarms();
    render();
  }
  activeAlarm = null;
  updateNextAlarm();
}

function snooze() {
  if (!activeAlarm) return dismiss();
  const now = new Date();
  now.setMinutes(now.getMinutes() + SNOOZE_MINUTES);
  const time = formatHM(now);
  alarms.push({
    id: "snooze-" + Date.now().toString(36),
    time,
    label: (activeAlarm.label || "アラーム") + " (スヌーズ)",
    enabled: true,
    days: [],
    snooze: true,
  });
  saveAlarms();
  render();
  ringingEl.classList.add("hidden");
  stopBeep();
  activeAlarm = null;
  updateNextAlarm();
}

function tick() {
  const now = new Date();
  const hm = formatHM(now);
  const ss = pad(now.getSeconds());
  clockEl.textContent = hm;
  secondsEl.textContent = ss;
  dateEl.textContent = formatDate(now);

  const triggerKey = `${hm}-${now.getDay()}`;
  if (now.getSeconds() === 0 && triggerKey !== lastTriggerKey) {
    lastTriggerKey = triggerKey;
    const matched = alarms.find((a) => {
      if (!a.enabled || a.time !== hm) return false;
      if (!a.days || a.days.length === 0) return true;
      return a.days.includes(now.getDay());
    });
    if (matched) trigger(matched);
  }
}

function applyTheme(theme) {
  if (theme === "light") {
    document.documentElement.setAttribute("data-theme", "light");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved) {
    applyTheme(saved);
  } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
    applyTheme("light");
  }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "light" ? "dark" : "light";
  applyTheme(next);
  localStorage.setItem(THEME_KEY, next);
}

function updateNotifyButton() {
  if (!("Notification" in window)) {
    notifyBtn.textContent = "非対応";
    notifyBtn.classList.add("granted");
    notifyBtn.disabled = true;
    return;
  }
  if (Notification.permission === "granted") {
    notifyBtn.textContent = "許可済み";
    notifyBtn.classList.add("granted");
  } else if (Notification.permission === "denied") {
    notifyBtn.textContent = "ブロック中";
    notifyBtn.classList.add("granted");
  } else {
    notifyBtn.textContent = "許可する";
    notifyBtn.classList.remove("granted");
  }
}

async function requestNotify() {
  if (!("Notification" in window) || Notification.permission !== "default") return;
  await Notification.requestPermission();
  updateNotifyButton();
}

dayPickerEl.querySelectorAll(".day").forEach((btn) => {
  btn.addEventListener("click", () => {
    const day = Number(btn.dataset.day);
    if (selectedDays.has(day)) {
      selectedDays.delete(day);
      btn.classList.remove("active");
    } else {
      selectedDays.add(day);
      btn.classList.add("active");
    }
  });
});

addBtn.addEventListener("click", addAlarm);
inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addAlarm();
});
labelEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addAlarm();
});
stopBtn.addEventListener("click", dismiss);
snoozeBtn.addEventListener("click", snooze);
themeToggleBtn.addEventListener("click", toggleTheme);
notifyBtn.addEventListener("click", requestNotify);

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !ringingEl.classList.contains("hidden")) {
    dismiss();
  }
});

initTheme();
updateNotifyButton();
render();
tick();
updateNextAlarm();
setInterval(tick, 1000);
nextAlarmTimer = setInterval(updateNextAlarm, 30000);
