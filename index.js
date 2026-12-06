const STORAGE_KEY = "fanqie-yike-state-v1";
const SCENERY_KEY = "fanqie-yike-scenery-v1";
const SOUND_LIBRARY_KEY = "fanqie-yike-sound-library-v1";
const SOUND_DB_NAME = "fanqie-yike-sounds-db";
const SOUND_DB_VERSION = 1;
const SOUND_STORE = "library";
const LEGACY_SOUND_KEYS = {
  focus: "fanqie-yike-sound-focus-v1",
  break: "fanqie-yike-sound-break-v1",
};
const MAX_SOUND_BYTES = 10 * 1024 * 1024;
const MAX_CUSTOM_SOUNDS = 8;
const AUDIO_EXTENSIONS = [".mp3", ".wav", ".m4a", ".ogg", ".aac", ".flac", ".webm", ".mp4"];
const SOUND_PRESETS = {
  focus: {
    default: { label: "默认 · 柔和合成", file: null },
    pluck: { label: "轻拨弦", file: "./sounds/focus-pluck.ogg" },
    glass: { label: "玻璃叮", file: "./sounds/focus-glass.ogg" },
  },
  break: {
    default: { label: "默认 · 惊喜合成", file: null },
    pizzicato: { label: "拨弦短句", file: "./sounds/break-pizzicato.ogg" },
    "8bit": { label: "8-bit 通关", file: "./sounds/break-8bit.ogg" },
  },
};
const BUILTIN_SOUND_IDS = {
  focus: Object.keys(SOUND_PRESETS.focus),
  break: Object.keys(SOUND_PRESETS.break),
};

const DEFAULT_STATE = {
  settings: {
    focusMinutes: 25,
    shortMinutes: 5,
    longMinutes: 15,
    longGap: 4,
    dailyGoal: 6,
    theme: "clay",
    sound: true,
    notifications: false,
    autoBreak: false,
    scenery: false,
    soundFocusPreset: "default",
    soundBreakPreset: "default",
  },
  sessions: [],
  currentTask: "",
  completedSinceLongBreak: 0,
};

const quotes = [
  "“完成，比完美更接近目标。”",
  "“慢一点，也是在向前。”",
  "“专注，是把时间交给真正重要的事。”",
  "“不用做完所有事，只做眼前这一件。”",
  "“今天的投入，会成为明天的底气。”",
  "“安静地做，时间会给出答案。”",
  "“每一小步，都算数。”",
];

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];

function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return cloneDefaults();
    const rawSettings = saved.settings || {};
    const settings = { ...DEFAULT_STATE.settings, ...rawSettings };
    return {
      ...cloneDefaults(),
      ...saved,
      settings,
      sessions: Array.isArray(saved.sessions) ? saved.sessions : [],
    };
  } catch {
    return cloneDefaults();
  }
}

let state = loadState();
let sceneryImage = loadSceneryImage();
let soundLibrary = [];
let pendingSoundUpload = null;
let renamingSoundId = null;
let previewAudio = null;
let timer = {
  mode: "focus",
  running: false,
  remaining: state.settings.focusMinutes * 60,
  total: state.settings.focusMinutes * 60,
  endAt: null,
  tickId: null,
};

const modes = {
  focus: { label: "专注", ready: "准备专注", running: "保持专注", button: "开始专注" },
  shortBreak: { label: "小憩", ready: "放松一下", running: "正在小憩", button: "开始小憩" },
  longBreak: { label: "长休息", ready: "好好休息", running: "正在休息", button: "开始休息" },
};

const modeSeconds = () => ({
  focus: state.settings.focusMinutes * 60,
  shortBreak: state.settings.shortMinutes * 60,
  longBreak: state.settings.longMinutes * 60,
});

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatTime(seconds) {
  const value = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function escapeHTML(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function sessionDate(session) {
  return new Date(session.completedAt);
}

function sessionsForDate(date = new Date()) {
  const key = localDateKey(date);
  return state.sessions.filter((session) => localDateKey(sessionDate(session)) === key);
}

function minutesFrom(sessions) {
  return sessions.reduce((sum, session) => sum + Number(session.minutes || 0), 0);
}

function startOfWeek(date = new Date()) {
  const result = new Date(date);
  const day = result.getDay() || 7;
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() - day + 1);
  return result;
}

function tomatoIcon(filled = true) {
  return `<span class="mini-tomato${filled ? "" : " is-empty"}" aria-hidden="true">
    <svg viewBox="0 0 32 32"><path d="M15.7 8.5c-5.8 0-10.5 4.2-10.5 9.5 0 5.6 4.7 10 10.8 10s10.8-4.4 10.8-10c0-5.3-4.7-9.5-10.5-9.5h-.6Z"/><path class="leaf" d="M16.2 9.6c-.3-3.1 1-5.2 3.7-6.3.6 2.9-.4 5.1-3.7 6.3Zm-.7-.5c-1.6-2.1-3.6-2.8-6-2.1 1.1 2.5 3.1 3.2 6 2.1Z"/></svg>
  </span>`;
}

function updateGreeting() {
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 6 ? "夜深了" : hour < 11 ? "早上好" : hour < 14 ? "中午好" : hour < 18 ? "下午好" : "晚上好";
  const weekday = new Intl.DateTimeFormat("zh-CN", { weekday: "long" }).format(now);
  const date = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(now);
  $("#day-greeting").textContent = greeting;
  $("#today-label").textContent = `${date} · ${weekday}`;
  $("#daily-quote").textContent = quotes[now.getDate() % quotes.length];
}

function updateTimerUI() {
  const display = $("#timer-display");
  const progress = timer.total ? 100 - (timer.remaining / timer.total) * 100 : 0;
  display.textContent = formatTime(timer.remaining);
  display.dateTime = `PT${Math.ceil(timer.remaining)}S`;
  $("#ring-progress").style.strokeDashoffset = String(-Math.max(0, Math.min(100, progress)));
  $("#focus-heading").textContent = timer.running ? modes[timer.mode].running : modes[timer.mode].ready;

  const toggle = $("#toggle-timer");
  toggle.classList.toggle("is-running", timer.running);
  $("span", toggle).textContent = timer.running ? "暂停一下" : modes[timer.mode].button;
  document.title = timer.running ? `${formatTime(timer.remaining)} · ${modes[timer.mode].label}` : "番茄一刻";
}

function setMode(mode, shouldRender = true) {
  stopTick();
  timer.mode = mode;
  timer.running = false;
  timer.total = modeSeconds()[mode];
  timer.remaining = timer.total;
  timer.endAt = null;
  $$(".mode-button").forEach((button) => button.classList.toggle("is-active", button.dataset.mode === mode));
  if (shouldRender) updateTimerUI();
}

function startTick() {
  timer.running = true;
  timer.endAt = Date.now() + timer.remaining * 1000;
  clearInterval(timer.tickId);
  timer.tickId = setInterval(tick, 250);
  tick();
}

function stopTick() {
  if (timer.running && timer.endAt) {
    timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  }
  timer.running = false;
  timer.endAt = null;
  clearInterval(timer.tickId);
  timer.tickId = null;
}

function toggleTimer() {
  if (timer.running) stopTick();
  else startTick();
  updateTimerUI();
}

function tick() {
  timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  updateTimerUI();
  if (timer.remaining <= 0) finishCurrentMode();
}

function finishCurrentMode() {
  const finishedMode = timer.mode;
  stopTick();

  if (finishedMode === "focus") {
    playEndSound("focus");
    recordFocusSession();
    state.completedSinceLongBreak += 1;
    saveState();
    showCelebration();
    notify("专注完成", "这一刻完成了，起来活动一下吧。");
    const needsLongBreak = state.completedSinceLongBreak >= state.settings.longGap;
    if (needsLongBreak) state.completedSinceLongBreak = 0;
    setMode(needsLongBreak ? "longBreak" : "shortBreak");
    if (state.settings.autoBreak) {
      closeModal($("#celebration-modal"));
      startTick();
    }
  } else {
    playEndSound("break");
    setMode("focus");
    notify("休息结束", "准备好后，开始下一次专注。");
  }
  saveState();
  renderAll();
}

function recordFocusSession() {
  state.sessions.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    task: state.currentTask.trim() || "自由专注",
    minutes: state.settings.focusMinutes,
    completedAt: new Date().toISOString(),
  });
  state.sessions = state.sessions.slice(0, 1000);
}

function skipMode() {
  const next = timer.mode === "focus"
    ? (state.completedSinceLongBreak + 1 >= state.settings.longGap ? "longBreak" : "shortBreak")
    : "focus";
  setMode(next);
  showToast(`已切换到${modes[next].label}`);
}

function resetTimer() {
  setMode(timer.mode);
  showToast("计时已重新开始");
}

function createSoundId() {
  return crypto.randomUUID ? crypto.randomUUID() : `sound-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function libraryPresetId(id) {
  return `lib:${id}`;
}

function parseLibraryPreset(preset) {
  if (!preset?.startsWith("lib:")) return null;
  return preset.slice(4);
}

function suggestedSoundName(fileName = "") {
  const base = fileName.replace(/\.[^.]+$/, "").trim();
  return (base || "我的音效").slice(0, 24);
}

function openSoundDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SOUND_DB_NAME, SOUND_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SOUND_STORE)) {
        db.createObjectStore(SOUND_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("indexeddb open failed"));
  });
}

function dataUrlToBlob(dataUrl) {
  const [header, data] = String(dataUrl).split(",");
  const mime = header.match(/:(.*?);/)?.[1] || "audio/mpeg";
  const binary = atob(data || "");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mime });
}

function ensureSoundUrl(sound) {
  if (!sound) return "";
  if (sound.url) return sound.url;
  if (sound.blob instanceof Blob) {
    sound.url = URL.createObjectURL(sound.blob);
    return sound.url;
  }
  return sound.dataUrl || "";
}

function revokeSoundUrl(sound) {
  if (sound?.url) {
    URL.revokeObjectURL(sound.url);
    sound.url = "";
  }
}

function loadLegacyCustomSound(kind) {
  try {
    const raw = localStorage.getItem(LEGACY_SOUND_KEYS[kind]);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.dataUrl) return null;
    return {
      id: createSoundId(),
      name: suggestedSoundName(parsed.name) || (kind === "break" ? "旧休息音效" : "旧专注音效"),
      dataUrl: parsed.dataUrl,
    };
  } catch {
    return null;
  }
}

function readLocalStorageLibrary() {
  try {
    const raw = localStorage.getItem(SOUND_LIBRARY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item?.dataUrl && item?.name)
      .slice(0, MAX_CUSTOM_SOUNDS)
      .map((item) => ({
        id: item.id || createSoundId(),
        name: String(item.name).slice(0, 24),
        dataUrl: item.dataUrl,
      }));
  } catch {
    return [];
  }
}

async function loadSoundLibraryFromDb() {
  const db = await openSoundDb();
  try {
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction(SOUND_STORE, "readonly");
      const request = tx.objectStore(SOUND_STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error("indexeddb read failed"));
    });
    return rows
      .filter((item) => item?.id && item?.name && (item.blob || item.dataUrl))
      .slice(0, MAX_CUSTOM_SOUNDS)
      .map((item) => ({
        id: item.id,
        name: String(item.name).slice(0, 24),
        blob: item.blob instanceof Blob ? item.blob : null,
        dataUrl: item.dataUrl || "",
        mimeType: item.mimeType || item.blob?.type || "",
        url: "",
      }));
  } finally {
    db.close();
  }
}

async function persistSoundLibrary(library = soundLibrary) {
  try {
    const db = await openSoundDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SOUND_STORE, "readwrite");
      const store = tx.objectStore(SOUND_STORE);
      store.clear();
      library.forEach((item) => {
        store.put({
          id: item.id,
          name: item.name,
          blob: item.blob instanceof Blob ? item.blob : null,
          dataUrl: item.blob instanceof Blob ? null : (item.dataUrl || null),
          mimeType: item.mimeType || item.blob?.type || "",
        });
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("indexeddb write failed"));
      tx.onabort = () => reject(tx.error || new Error("indexeddb aborted"));
    });
    db.close();
    try { localStorage.removeItem(SOUND_LIBRARY_KEY); } catch { /* ignore */ }
    return { ok: true };
  } catch (error) {
    const quota = error?.name === "QuotaExceededError" || error?.code === 22;
    return {
      ok: false,
      reason: quota ? "quota" : "unknown",
      error,
    };
  }
}

async function loadSoundLibrary() {
  let library = [];
  try {
    library = await loadSoundLibraryFromDb();
  } catch {
    library = [];
  }

  let migrated = false;
  const fromLocal = readLocalStorageLibrary();
  fromLocal.forEach((item) => {
    if (library.length >= MAX_CUSTOM_SOUNDS) return;
    if (library.some((sound) => sound.id === item.id || sound.dataUrl === item.dataUrl)) return;
    const blob = dataUrlToBlob(item.dataUrl);
    library.push({
      id: item.id,
      name: item.name,
      blob,
      dataUrl: "",
      mimeType: blob.type,
      url: "",
    });
    migrated = true;
  });
  if (fromLocal.length) {
    try { localStorage.removeItem(SOUND_LIBRARY_KEY); } catch { /* ignore */ }
  }

  ["focus", "break"].forEach((kind) => {
    if (library.length >= MAX_CUSTOM_SOUNDS) return;
    const legacy = loadLegacyCustomSound(kind);
    if (!legacy) return;
    const blob = dataUrlToBlob(legacy.dataUrl);
    const duplicate = library.some((sound) => sound.blob?.size === blob.size && sound.name === legacy.name);
    if (!duplicate) {
      library.push({
        id: legacy.id,
        name: legacy.name,
        blob,
        dataUrl: "",
        mimeType: blob.type,
        url: "",
      });
      migrated = true;
    }
    try { localStorage.removeItem(LEGACY_SOUND_KEYS[kind]); } catch { /* ignore */ }

    const presetKey = kind === "break" ? "soundBreakPreset" : "soundFocusPreset";
    if (state?.settings?.[presetKey] === "custom") {
      state.settings[presetKey] = libraryPresetId(legacy.id);
    }
  });

  if (migrated && library.length) {
    const saved = await persistSoundLibrary(library);
    if (!saved.ok) {
      // 迁移失败时仍先提供内存中的音效，避免页面空白
      console.warn("sound library migration failed", saved.error);
    }
  }

  return library.map((item) => ({
    ...item,
    url: item.blob instanceof Blob ? URL.createObjectURL(item.blob) : "",
  }));
}

function getLibrarySound(id) {
  return soundLibrary.find((item) => item.id === id) || null;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isAudioFile(file) {
  if (file.type && file.type.startsWith("audio/")) return true;
  const name = (file.name || "").toLowerCase();
  return AUDIO_EXTENSIONS.some((ext) => name.endsWith(ext));
}

function showAlert({ eyebrow = "出了点问题", title, message }) {
  $("#alert-eyebrow").textContent = eyebrow;
  $("#alert-title").textContent = title;
  $("#alert-copy").textContent = message;
  openModal($("#alert-modal"));
  setTimeout(() => $("#alert-ok").focus(), 50);
}

function openSoundNameModal({ title, eyebrow, hint, value, onSave }) {
  pendingSoundUpload = typeof onSave === "function" ? { onSave } : null;
  renamingSoundId = null;
  $("#sound-name-title").textContent = title;
  $("#sound-name-eyebrow").textContent = eyebrow;
  $("#sound-name-hint").textContent = hint;
  $("#sound-name-input").value = value;
  $("#sound-name-save").textContent = "保存";
  openModal($("#sound-name-modal"));
  setTimeout(() => {
    const input = $("#sound-name-input");
    input.focus();
    input.select();
  }, 50);
}

function getAudioContext() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  return new AudioContext();
}

function playFocusChime() {
  try {
    const context = getAudioContext();
    const now = context.currentTime;
    [523.25, 659.25, 783.99].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now + index * 0.16);
      gain.gain.linearRampToValueAtTime(0.12, now + index * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.16 + 0.7);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + index * 0.16);
      oscillator.stop(now + index * 0.16 + 0.72);
    });
  } catch {
    // Audio is a progressive enhancement.
  }
}

function playBreakSurprise() {
  try {
    const context = getAudioContext();
    const now = context.currentTime;
    const master = context.createGain();
    master.gain.setValueAtTime(0.9, now);
    master.connect(context.destination);

    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = index % 2 === 0 ? "triangle" : "square";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      oscillator.connect(gain).connect(master);
      oscillator.start(now);
      oscillator.stop(now + 0.6);
    });

    [784, 988, 1175, 1568].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = now + 0.18 + index * 0.09;
      oscillator.type = "sawtooth";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.32, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      oscillator.connect(gain).connect(master);
      oscillator.start(start);
      oscillator.stop(start + 0.38);
    });

    const sparkle = context.createOscillator();
    const sparkleGain = context.createGain();
    sparkle.type = "sine";
    sparkle.frequency.setValueAtTime(2093, now + 0.55);
    sparkleGain.gain.setValueAtTime(0, now + 0.55);
    sparkleGain.gain.linearRampToValueAtTime(0.4, now + 0.57);
    sparkleGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    sparkle.connect(sparkleGain).connect(master);
    sparkle.start(now + 0.55);
    sparkle.stop(now + 1.15);
  } catch {
    // Audio is a progressive enhancement.
  }
}

function stopPreviewAudio() {
  if (!previewAudio) return;
  previewAudio.pause();
  previewAudio.currentTime = 0;
  previewAudio = null;
}

function playFileSound(src) {
  stopPreviewAudio();
  previewAudio = new Audio(src);
  previewAudio.volume = 1;
  return previewAudio.play().catch(() => {
    showToast("音效播放失败，换一个试试");
  });
}

function normalizeSoundPreset(kind, preset) {
  if (BUILTIN_SOUND_IDS[kind].includes(preset)) return preset;
  const libraryId = parseLibraryPreset(preset);
  if (libraryId && getLibrarySound(libraryId)) return preset;
  return "default";
}

function getSoundPreset(kind) {
  const key = kind === "break" ? "soundBreakPreset" : "soundFocusPreset";
  return normalizeSoundPreset(kind, state.settings[key]);
}

function setSoundPreset(kind, preset) {
  const next = normalizeSoundPreset(kind, preset);
  if (kind === "break") state.settings.soundBreakPreset = next;
  else state.settings.soundFocusPreset = next;
}

function getSoundLabel(kind, preset = getSoundPreset(kind)) {
  const libraryId = parseLibraryPreset(preset);
  if (libraryId) {
    const sound = getLibrarySound(libraryId);
    return sound ? sound.name : SOUND_PRESETS[kind].default.label;
  }
  return SOUND_PRESETS[kind][preset]?.label || SOUND_PRESETS[kind].default.label;
}

function playEndSound(kind, { force = false } = {}) {
  if (!force && !state.settings.sound) return;
  const preset = getSoundPreset(kind);
  const libraryId = parseLibraryPreset(preset);
  if (libraryId) {
    const sound = getLibrarySound(libraryId);
    const src = ensureSoundUrl(sound);
    if (src) {
      playFileSound(src);
      return;
    }
  } else {
    const file = SOUND_PRESETS[kind][preset]?.file;
    if (file) {
      playFileSound(file);
      return;
    }
  }
  if (kind === "break") playBreakSurprise();
  else playFocusChime();
}

function renderLibraryPresetOptions(kind) {
  const container = $(`#sound-presets-${kind}`);
  $$(".is-library", container).forEach((node) => node.remove());
  soundLibrary.forEach((sound) => {
    const label = document.createElement("label");
    label.className = "is-library";
    label.innerHTML = `<input type="radio" name="sound-${kind}" value="${libraryPresetId(sound.id)}"><span></span>`;
    $("span", label).textContent = sound.name;
    container.appendChild(label);
  });
}

function updateSoundControls() {
  ["focus", "break"].forEach((kind) => {
    renderLibraryPresetOptions(kind);
    let preset = getSoundPreset(kind);
    const radios = $$(`input[name="sound-${kind}"]`);
    const matched = radios.find((input) => input.value === preset);
    if (matched) {
      matched.checked = true;
    } else {
      const fallback = radios.find((input) => input.value === "default");
      if (fallback) fallback.checked = true;
      setSoundPreset(kind, "default");
      preset = "default";
    }
    $(`#sound-label-${kind}`).textContent = getSoundLabel(kind, preset);
    $(`#sound-reset-${kind}`).hidden = preset === "default";
  });

  $("#sound-library-count").textContent = `${soundLibrary.length} / ${MAX_CUSTOM_SOUNDS}`;
  $("#sound-library-empty").hidden = soundLibrary.length > 0;
  const uploadLabel = $("#sound-library-upload-label");
  uploadLabel.classList.toggle("is-disabled", soundLibrary.length >= MAX_CUSTOM_SOUNDS);
  $("#sound-library-file").disabled = soundLibrary.length >= MAX_CUSTOM_SOUNDS;

  $("#sound-library-list").innerHTML = soundLibrary.map((sound) => `
    <li class="sound-library-item" data-sound-id="${sound.id}">
      <div>
        <strong title="${escapeHTML(sound.name)}">${escapeHTML(sound.name)}</strong>
        <span class="sound-library-meta">可用于专注结束 / 休息结束</span>
      </div>
      <div class="sound-library-item-actions">
        <button type="button" class="secondary-button small-action" data-library-preview="${sound.id}">试听</button>
        <button type="button" class="text-button" data-library-rename="${sound.id}">改名</button>
        <button type="button" class="text-button danger" data-library-delete="${sound.id}">删除</button>
      </div>
    </li>
  `).join("");
}

function readSoundFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

async function handleLibraryFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;

  if (soundLibrary.length >= MAX_CUSTOM_SOUNDS) {
    showAlert({
      eyebrow: "上传未成功",
      title: "音效库已满",
      message: `最多只能保存 ${MAX_CUSTOM_SOUNDS} 个自定义音效。请先删除一个，再上传新的。`,
    });
    return;
  }

  if (!isAudioFile(file)) {
    showAlert({
      eyebrow: "上传未成功",
      title: "这不是可用的音频文件",
      message: `「${file.name}」看起来不是 mp3 / wav / m4a 等音频。请换一个音效文件再试。`,
    });
    return;
  }

  if (file.size > MAX_SOUND_BYTES) {
    showAlert({
      eyebrow: "上传未成功",
      title: "音效文件太大了",
      message: `当前限制是 ${formatBytes(MAX_SOUND_BYTES)}，你选的「${file.name}」有 ${formatBytes(file.size)}。请压缩后再上传，或换一个更短的音效。`,
    });
    return;
  }

  openSoundNameModal({
    title: "怎么称呼这个音效？",
    eyebrow: "给音效起个名字",
    hint: "上传后会出现在「我的音效」里，也可在上方直接选用。",
    value: suggestedSoundName(file.name),
    onSave: async (name) => {
      const blob = file.slice(0, file.size, file.type || "audio/mpeg");
      const sound = {
        id: createSoundId(),
        name,
        blob,
        dataUrl: "",
        mimeType: blob.type || "audio/mpeg",
        url: "",
      };
      const nextLibrary = [...soundLibrary, sound];
      const saved = await persistSoundLibrary(nextLibrary);
      if (!saved.ok) {
        showAlert({
          eyebrow: "上传未成功",
          title: "音效没有保存上",
          message: saved.reason === "quota"
            ? `「${name}」（${formatBytes(file.size)}）仍然太大，浏览器扩展存储也写不下。请换一个更小的文件后再试。`
            : `「${name}」保存失败。请确认用 http://localhost 打开页面（不要直接双击 html），然后重试。`,
        });
        return false;
      }
      sound.url = URL.createObjectURL(blob);
      soundLibrary = nextLibrary;
      setSoundPreset("focus", libraryPresetId(sound.id));
      saveState();
      updateSoundControls();
      playFileSound(sound.url);
      showToast(`已添加音效「${name}」`);
      return true;
    },
  });
}

async function handleSoundNameSubmit(event) {
  event.preventDefault();
  const name = $("#sound-name-input").value.trim();
  if (!name) {
    showToast("请先填写音效名称");
    $("#sound-name-input").focus();
    return;
  }

  const saveButton = $("#sound-name-save");
  saveButton.disabled = true;

  try {
    if (renamingSoundId) {
      const target = getLibrarySound(renamingSoundId);
      if (!target) {
        closeModal($("#sound-name-modal"));
        renamingSoundId = null;
        return;
      }
      const previousName = target.name;
      target.name = name.slice(0, 24);
      const saved = await persistSoundLibrary();
      if (!saved.ok) {
        target.name = previousName;
        showAlert({
          eyebrow: "改名未成功",
          title: "名称没有保存上",
          message: "写入浏览器存储时失败，请稍后再试。",
        });
        return;
      }
      renamingSoundId = null;
      closeModal($("#sound-name-modal"));
      updateSoundControls();
      showToast(`已改名为「${name}」`);
      return;
    }

    if (!pendingSoundUpload?.onSave) {
      closeModal($("#sound-name-modal"));
      return;
    }
    const ok = await pendingSoundUpload.onSave(name.slice(0, 24));
    if (ok !== false) {
      pendingSoundUpload = null;
      closeModal($("#sound-name-modal"));
    }
  } finally {
    saveButton.disabled = false;
  }
}

function renameLibrarySound(id) {
  const sound = getLibrarySound(id);
  if (!sound) return;
  renamingSoundId = id;
  pendingSoundUpload = null;
  $("#sound-name-title").textContent = "修改音效名称";
  $("#sound-name-eyebrow").textContent = "换个更好记的名字";
  $("#sound-name-hint").textContent = "名称会显示在专注结束 / 休息结束的备选里。";
  $("#sound-name-input").value = sound.name;
  $("#sound-name-save").textContent = "保存";
  openModal($("#sound-name-modal"));
  setTimeout(() => {
    const input = $("#sound-name-input");
    input.focus();
    input.select();
  }, 50);
}

async function deleteLibrarySound(id) {
  const sound = getLibrarySound(id);
  if (!sound) return;
  if (!window.confirm(`确定删除音效「${sound.name}」吗？`)) return;

  const previous = soundLibrary;
  soundLibrary = soundLibrary.filter((item) => item.id !== id);
  const saved = await persistSoundLibrary();
  if (!saved.ok) {
    soundLibrary = previous;
    showAlert({
      eyebrow: "删除未成功",
      title: "音效没有删掉",
      message: "写入浏览器存储时失败，请稍后再试。",
    });
    return;
  }

  revokeSoundUrl(sound);
  ["focus", "break"].forEach((kind) => {
    if (parseLibraryPreset(getSoundPreset(kind)) === id) setSoundPreset(kind, "default");
  });
  saveState();
  updateSoundControls();
  showToast(`已删除「${sound.name}」`);
}

function resetSoundPreset(kind) {
  setSoundPreset(kind, "default");
  saveState();
  updateSoundControls();
  playEndSound(kind, { force: true });
  showToast("已恢复默认音效");
}

function handleSoundPresetChange(kind, preset) {
  setSoundPreset(kind, preset);
  saveState();
  updateSoundControls();
  playEndSound(kind, { force: true });
}

function notify(title, body) {
  if (state.settings.notifications && Notification.permission === "granted") {
    new Notification(title, { body, icon: "./icons/icon192.png" });
  }
}

function renderDailyProgress() {
  const todaySessions = sessionsForDate();
  const count = todaySessions.length;
  const goal = state.settings.dailyGoal;
  $("#today-count").textContent = count;
  $("#daily-goal-label").textContent = goal;
  $("#daily-progress-bar").style.width = `${Math.min(100, (count / goal) * 100)}%`;
  $("#tomato-row").innerHTML = Array.from({ length: goal }, (_, index) => tomatoIcon(index < count)).join("");
  $("#day-message").textContent = count >= goal
    ? "今日目标已完成，做得真好。"
    : count ? `已投入 ${minutesFrom(todaySessions)} 分钟，继续按自己的节奏。` : "把注意力放回这一刻。";
}

function sessionItem(session, showDate = false) {
  const date = sessionDate(session);
  const time = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
  const day = showDate ? new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(date) : "今天";
  return `<li class="session-item">
    <i class="session-dot"></i>
    <div class="session-main">
      <strong title="${escapeHTML(session.task)}">${escapeHTML(session.task)}</strong>
      <span>${day} · ${time}</span>
    </div>
    <span class="session-meta">${Number(session.minutes)} 分钟</span>
  </li>`;
}

function renderSessions() {
  const todaySessions = sessionsForDate();
  $("#recent-empty").hidden = todaySessions.length > 0;
  $("#recent-list").innerHTML = todaySessions.slice(0, 4).map((session) => sessionItem(session)).join("");
  $("#history-empty").hidden = state.sessions.length > 0;
  $("#history-list").innerHTML = state.sessions.slice(0, 50).map((session) => sessionItem(session, true)).join("");
}

function calculateStreak() {
  const activeDays = new Set(state.sessions.map((session) => localDateKey(sessionDate(session))));
  if (!activeDays.size) return 0;
  let cursor = new Date();
  if (!activeDays.has(localDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (activeDays.has(localDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function renderStats() {
  const today = sessionsForDate();
  const weekStart = startOfWeek();
  const week = state.sessions.filter((session) => sessionDate(session) >= weekStart);
  $("#stat-today-minutes").innerHTML = `${minutesFrom(today)}<small>分钟</small>`;
  $("#stat-today-sessions").textContent = `${today.length} 个番茄`;
  $("#stat-week-minutes").innerHTML = `${minutesFrom(week)}<small>分钟</small>`;
  $("#stat-week-sessions").textContent = `${week.length} 个番茄`;
  $("#stat-streak").innerHTML = `${calculateStreak()}<small>天</small>`;
  renderWeekChart();
}

function renderWeekChart() {
  const dates = Array.from({ length: 7 }, (_, offset) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - 6 + offset);
    return date;
  });
  const values = dates.map((date) => minutesFrom(sessionsForDate(date)));
  const max = Math.max(60, ...values);
  const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
  $("#week-chart").innerHTML = dates.map((date, index) => {
    const height = values[index] ? Math.max(3, (values[index] / max) * 92) : 1;
    const isToday = localDateKey(date) === localDateKey();
    return `<div class="bar-column${isToday ? " is-today" : ""}" title="${date.getMonth() + 1}月${date.getDate()}日：${values[index]} 分钟">
      <span class="bar-value">${values[index]}</span>
      <i class="bar" style="height:${height}%"></i>
      <span class="bar-label">${isToday ? "今" : weekdays[date.getDay()]}</span>
    </div>`;
  }).join("");
}

function renderTask() {
  $("#task-label").textContent = state.currentTask || "写下这次要完成的事";
  $("#task-input").value = state.currentTask;
}

function renderSettings() {
  $("#focus-minutes").value = state.settings.focusMinutes;
  $("#short-minutes").value = state.settings.shortMinutes;
  $("#long-minutes").value = state.settings.longMinutes;
  $("#long-gap").value = state.settings.longGap;
  $("#daily-goal").value = state.settings.dailyGoal;
  $("#goal-output").textContent = state.settings.dailyGoal;
  $("#sound-enabled").checked = state.settings.sound;
  $("#notifications-enabled").checked = state.settings.notifications;
  $("#auto-break").checked = state.settings.autoBreak;
  $("#scenery-enabled").checked = state.settings.scenery;
  const themeInput = $(`input[name="theme"][value="${state.settings.theme}"]`);
  if (themeInput) themeInput.checked = true;
  document.documentElement.dataset.theme = state.settings.theme;
  updateSceneryControls();
  updateSoundControls();
}

function loadSceneryImage() {
  try {
    return localStorage.getItem(SCENERY_KEY) || "";
  } catch {
    return "";
  }
}

function persistSceneryImage(dataUrl) {
  try {
    if (dataUrl) localStorage.setItem(SCENERY_KEY, dataUrl);
    else localStorage.removeItem(SCENERY_KEY);
    return true;
  } catch {
    return false;
  }
}

function applyScenery(enabled = state.settings.scenery) {
  const layer = $("#scenery-layer");
  layer.style.backgroundImage = sceneryImage ? `url("${sceneryImage}")` : "";
  document.documentElement.dataset.scenery = enabled && sceneryImage ? "on" : "off";
}

function updateSceneryControls() {
  const preview = $("#scenery-preview");
  const hasImage = Boolean(sceneryImage);
  preview.style.backgroundImage = hasImage ? `url("${sceneryImage}")` : "";
  preview.dataset.empty = hasImage ? "false" : "true";
  $("#scenery-remove").hidden = !hasImage;
}

function compressImage(file, maxSize = 1920, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("decode failed"));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL("image/jpeg", quality));
        } catch {
          reject(new Error("encode failed"));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleSceneryFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("请选择图片文件");
    return;
  }
  showToast("正在处理图片…");
  try {
    const dataUrl = await compressImage(file);
    if (!persistSceneryImage(dataUrl)) {
      showToast("图片太大，无法保存到本地");
      return;
    }
    sceneryImage = dataUrl;
    state.settings.scenery = true;
    saveState();
    $("#scenery-enabled").checked = true;
    updateSceneryControls();
    applyScenery(true);
    showToast("背景图片已更新");
  } catch {
    showToast("图片读取失败，换一张试试");
  }
}

function removeScenery() {
  sceneryImage = "";
  persistSceneryImage("");
  updateSceneryControls();
  applyScenery();
  showToast("背景图片已移除");
}

function renderAll() {
  updateGreeting();
  renderDailyProgress();
  renderSessions();
  renderStats();
  renderTask();
  renderSettings();
  updateTimerUI();
}

function switchView(name) {
  $$(".view").forEach((view) => view.classList.toggle("is-visible", view.id === `${name}-view`));
  $$(".tab").forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === name));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openModal(modal) {
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function closeModal(modal) {
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  if (modal.id === "sound-name-modal") {
    pendingSoundUpload = null;
    renamingSoundId = null;
  }
  if (!$(".modal-backdrop.is-open") && !$("#settings-panel").classList.contains("is-open")) {
    document.body.style.overflow = "";
  }
}

function showCelebration() {
  const today = sessionsForDate();
  $("#celebration-copy").textContent = state.currentTask
    ? `你为“${state.currentTask}”投入了 ${state.settings.focusMinutes} 分钟。`
    : `你刚刚为重要的事投入了 ${state.settings.focusMinutes} 分钟。`;
  $("#celebration-count").textContent = today.length;
  $("#celebration-minutes").textContent = minutesFrom(today);
  openModal($("#celebration-modal"));
}

let toastTimeout;
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("is-visible"), 2200);
}

function openSettings() {
  renderSettings();
  $("#settings-panel").classList.add("is-open");
  $("#settings-panel").setAttribute("aria-hidden", "false");
  $("#drawer-backdrop").classList.add("is-open");
  document.body.style.overflow = "hidden";
}

function closeSettings() {
  $("#settings-panel").classList.remove("is-open");
  $("#settings-panel").setAttribute("aria-hidden", "true");
  $("#drawer-backdrop").classList.remove("is-open");
  document.body.style.overflow = "";
}

async function saveSettings(event) {
  event.preventDefault();
  const next = {
    focusMinutes: clampInput("#focus-minutes", 1, 120),
    shortMinutes: clampInput("#short-minutes", 1, 60),
    longMinutes: clampInput("#long-minutes", 1, 90),
    longGap: clampInput("#long-gap", 1, 12),
    dailyGoal: Number($("#daily-goal").value),
    theme: $('input[name="theme"]:checked')?.value || "clay",
    sound: $("#sound-enabled").checked,
    notifications: $("#notifications-enabled").checked,
    autoBreak: $("#auto-break").checked,
    scenery: $("#scenery-enabled").checked,
    soundFocusPreset: $('input[name="sound-focus"]:checked')?.value || "default",
    soundBreakPreset: $('input[name="sound-break"]:checked')?.value || "default",
  };

  next.soundFocusPreset = normalizeSoundPreset("focus", next.soundFocusPreset);
  next.soundBreakPreset = normalizeSoundPreset("break", next.soundBreakPreset);

  if (next.notifications && Notification.permission === "default") {
    const permission = await Notification.requestPermission();
    next.notifications = permission === "granted";
  }
  if (next.notifications && Notification.permission === "denied") {
    next.notifications = false;
    showToast("系统通知未获浏览器允许");
  }

  state.settings = next;
  saveState();
  document.documentElement.dataset.theme = next.theme;
  applyScenery(next.scenery);
  setMode(timer.mode);
  renderAll();
  closeSettings();
  showToast("设置已保存");
}

function clampInput(selector, min, max) {
  return Math.min(max, Math.max(min, Number($(selector).value) || min));
}

function exportData() {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: "番茄一刻",
    settings: state.settings,
    sessions: state.sessions,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `番茄一刻-${localDateKey()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("记录已导出");
}

function clearHistory() {
  if (!state.sessions.length) return;
  if (!window.confirm("确定清空全部专注记录吗？此操作无法撤销。")) return;
  state.sessions = [];
  state.completedSinceLongBreak = 0;
  saveState();
  renderAll();
  showToast("记录已清空");
}

function bindEvents() {
  $$(".tab").forEach((button) => button.addEventListener("click", () => switchView(button.dataset.view)));
  $$("[data-switch-view]").forEach((button) => button.addEventListener("click", () => switchView(button.dataset.switchView)));
  $$(".mode-button").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.mode)));
  $("#toggle-timer").addEventListener("click", toggleTimer);
  $("#reset-timer").addEventListener("click", resetTimer);
  $("#skip-timer").addEventListener("click", skipMode);

  $("#task-button").addEventListener("click", () => {
    openModal($("#task-modal"));
    setTimeout(() => $("#task-input").focus(), 100);
  });
  $("#task-form").addEventListener("submit", (event) => {
    event.preventDefault();
    state.currentTask = $("#task-input").value.trim();
    saveState();
    renderTask();
    closeModal($("#task-modal"));
    showToast(state.currentTask ? "本次目标已记下" : "已切换为自由专注");
  });
  $("#clear-task").addEventListener("click", () => {
    state.currentTask = "";
    saveState();
    renderTask();
    closeModal($("#task-modal"));
  });
  $$("[data-close-modal]").forEach((button) => button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop"))));
  $$(".modal-backdrop").forEach((backdrop) => backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeModal(backdrop);
  }));
  $("#celebration-next").addEventListener("click", () => closeModal($("#celebration-modal")));
  $("#alert-ok").addEventListener("click", () => closeModal($("#alert-modal")));

  $("#open-settings").addEventListener("click", openSettings);
  $("#close-settings").addEventListener("click", closeSettings);
  $("#drawer-backdrop").addEventListener("click", closeSettings);
  $("#settings-form").addEventListener("submit", saveSettings);
  $("#daily-goal").addEventListener("input", (event) => $("#goal-output").textContent = event.target.value);
  $$('input[name="theme"]').forEach((input) => input.addEventListener("change", () => {
    document.documentElement.dataset.theme = input.value;
  }));
  $("#scenery-enabled").addEventListener("change", (event) => {
    state.settings.scenery = event.target.checked;
    saveState();
    if (event.target.checked && !sceneryImage) {
      showToast("先选择一张背景图片");
      $("#scenery-file").click();
    }
    applyScenery(event.target.checked);
  });
  $("#scenery-file").addEventListener("change", handleSceneryFile);
  $("#scenery-remove").addEventListener("click", removeScenery);

  $("#sound-library-file").addEventListener("change", handleLibraryFile);
  $("#sound-library-upload-label").addEventListener("click", (event) => {
    if (soundLibrary.length >= MAX_CUSTOM_SOUNDS) {
      event.preventDefault();
      showAlert({
        eyebrow: "上传未成功",
        title: "音效库已满",
        message: `最多只能保存 ${MAX_CUSTOM_SOUNDS} 个自定义音效。请先删除一个，再上传新的。`,
      });
    }
  });
  $("#sound-name-form").addEventListener("submit", handleSoundNameSubmit);
  $("#sound-reset-focus").addEventListener("click", () => resetSoundPreset("focus"));
  $("#sound-reset-break").addEventListener("click", () => resetSoundPreset("break"));
  $("#sound-presets-focus").addEventListener("change", (event) => {
    if (event.target.matches('input[name="sound-focus"]')) {
      handleSoundPresetChange("focus", event.target.value);
    }
  });
  $("#sound-presets-break").addEventListener("change", (event) => {
    if (event.target.matches('input[name="sound-break"]')) {
      handleSoundPresetChange("break", event.target.value);
    }
  });
  $$("[data-preview-sound]").forEach((button) => {
    button.addEventListener("click", () => playEndSound(button.dataset.previewSound, { force: true }));
  });
  $("#sound-library-list").addEventListener("click", (event) => {
    const previewId = event.target.closest("[data-library-preview]")?.dataset.libraryPreview;
    const renameId = event.target.closest("[data-library-rename]")?.dataset.libraryRename;
    const deleteId = event.target.closest("[data-library-delete]")?.dataset.libraryDelete;
    if (previewId) {
      const sound = getLibrarySound(previewId);
      if (sound) playFileSound(ensureSoundUrl(sound));
    } else if (renameId) {
      renameLibrarySound(renameId);
    } else if (deleteId) {
      deleteLibrarySound(deleteId);
    }
  });

  $("#export-data").addEventListener("click", exportData);
  $("#clear-history").addEventListener("click", clearHistory);

  document.addEventListener("keydown", (event) => {
    const isTyping = ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
    if (event.code === "Space" && !isTyping && !$(".modal-backdrop.is-open") && !$("#settings-panel").classList.contains("is-open")) {
      event.preventDefault();
      toggleTimer();
    }
    if (event.key === "Escape") {
      $$(".modal-backdrop.is-open").forEach(closeModal);
      closeSettings();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && timer.running) tick();
  });
}

async function init() {
  bindEvents();
  try {
    soundLibrary = await loadSoundLibrary();
  } catch (error) {
    console.warn("sound library load failed", error);
    soundLibrary = [];
  }
  // 旧音效迁移后，把选用关系一并写回本地
  saveState();
  renderAll();
  applyScenery();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

init();
