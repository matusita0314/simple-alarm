const STORAGE_KEY = "simple-alarm.alarms";

const clockEl = document.getElementById("current-time");
const inputEl = document.getElementById("alarm-input");
const labelEl = document.getElementById("alarm-label");
const addBtn = document.getElementById("add-btn");
const listEl = document.getElementById("alarm-list");
const ringingEl = document.getElementById("ringing");
const ringingTextEl = document.getElementById("ringing-text");
const stopBtn = document.getElementById("stop-btn");

let alarms = loadAlarms();
let lastTriggerKey = "";
let audioCtx = null;
let beepTimer = null;

function loadAlarms() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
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

function formatNow(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function render() {
  listEl.innerHTML = "";
  if (alarms.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "アラームはまだありません";
    listEl.appendChild(empty);
    return;
  }

  alarms
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time))
    .forEach((alarm) => {
      const item = document.createElement("li");
      item.className = "alarm-item" + (alarm.enabled ? "" : " disabled");

      const time = document.createElement("span");
      time.className = "alarm-time";
      time.textContent = alarm.time;

      const label = document.createElement("span");
      label.className = "alarm-label";
      label.textContent = alarm.label || "";

      const toggle = document.createElement("button");
      toggle.className = "alarm-toggle" + (alarm.enabled ? " on" : "");
      toggle.setAttribute("aria-label", alarm.enabled ? "無効化" : "有効化");
      toggle.addEventListener("click", () => {
        alarm.enabled = !alarm.enabled;
        saveAlarms();
        render();
      });

      const del = document.createElement("button");
      del.className = "alarm-delete";
      del.setAttribute("aria-label", "削除");
      del.textContent = "×";
      del.addEventListener("click", () => {
        alarms = alarms.filter((a) => a.id !== alarm.id);
        saveAlarms();
        render();
      });

      item.append(time, label, toggle, del);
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
  });
  saveAlarms();
  inputEl.value = "";
  labelEl.value = "";
  render();
}

function startBeep() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
  }
  const beep = () => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.3, audioCtx.currentTime + 0.02);
    gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.4);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.4);
  };
  beep();
  beepTimer = setInterval(beep, 800);
}

function stopBeep() {
  if (beepTimer) {
    clearInterval(beepTimer);
    beepTimer = null;
  }
}

function trigger(alarm) {
  ringingTextEl.textContent = alarm.label ? `⏰ ${alarm.label}` : "⏰ アラーム";
  ringingEl.classList.remove("hidden");
  startBeep();
}

function dismiss() {
  ringingEl.classList.add("hidden");
  stopBeep();
}

function tick() {
  const now = new Date();
  clockEl.textContent = formatNow(now);

  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const triggerKey = `${hhmm}:${now.getSeconds() < 5 ? "a" : "b"}`;

  if (now.getSeconds() === 0 && triggerKey !== lastTriggerKey) {
    lastTriggerKey = triggerKey;
    const matched = alarms.find((a) => a.enabled && a.time === hhmm);
    if (matched) trigger(matched);
  }
}

addBtn.addEventListener("click", addAlarm);
inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addAlarm();
});
labelEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addAlarm();
});
stopBtn.addEventListener("click", dismiss);

render();
tick();
setInterval(tick, 1000);
