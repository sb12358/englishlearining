const DEFAULT_IMAGE = 'assets/current-week-placeholder.svg';

const dom = {
  loginPanel: document.getElementById('loginPanel'),
  adminApp: document.getElementById('adminApp'),
  loginForm: document.getElementById('loginForm'),
  loginUsername: document.getElementById('loginUsername'),
  loginPassword: document.getElementById('loginPassword'),
  loginStatus: document.getElementById('loginStatus'),
  logoutBtn: document.getElementById('logoutBtn'),

  uploadImageLabel: document.getElementById('uploadImageLabel'),
  weeklyImageInput: document.getElementById('weeklyImageInput'),
  toggleEditBtn: document.getElementById('toggleEditBtn'),
  saveLessonBtn: document.getElementById('saveLessonBtn'),
  undoLastPointBtn: document.getElementById('undoLastPointBtn'),
  clearPointsBtn: document.getElementById('clearPointsBtn'),
  newDraftBtn: document.getElementById('newDraftBtn'),
  voiceSelect: document.getElementById('voiceSelect'),
  speechRate: document.getElementById('speechRate'),
  speechRateValue: document.getElementById('speechRateValue'),
  stopSpeech: document.getElementById('stopSpeech'),
  settingsStatus: document.getElementById('settingsStatus'),
  modeText: document.getElementById('modeText'),
  currentLessonText: document.getElementById('currentLessonText'),
  themePoster: document.getElementById('themePoster'),
  hotspotsLayer: document.getElementById('hotspotsLayer'),
  lessonList: document.getElementById('lessonList'),
  cnSpeakBtn: document.getElementById('cnSpeakBtn'),
  cnManualInput: document.getElementById('cnManualInput'),
  cnManualBtn: document.getElementById('cnManualBtn'),
  cnSpeakStatus: document.getElementById('cnSpeakStatus'),
  cnSpeakResult: document.getElementById('cnSpeakResult'),
  videoForm: document.getElementById('videoForm'),
  videoTitleInput: document.getElementById('videoTitleInput'),
  videoUrlInput: document.getElementById('videoUrlInput'),
  videoTestBtn: document.getElementById('videoTestBtn'),
  videoSaveBtn: document.getElementById('videoSaveBtn'),
  videoFormStatus: document.getElementById('videoFormStatus'),
  videoPreviewTitle: document.getElementById('videoPreviewTitle'),
  videoPreviewFrame: document.getElementById('videoPreviewFrame'),
  videoPreviewOpen: document.getElementById('videoPreviewOpen'),
  videoListAdmin: document.getElementById('videoListAdmin'),

  createAdminForm: document.getElementById('createAdminForm'),
  createUsername: document.getElementById('createUsername'),
  createPassword: document.getElementById('createPassword'),
  createStatus: document.getElementById('createStatus'),
  changePwdForm: document.getElementById('changePwdForm'),
  changeUsername: document.getElementById('changeUsername'),
  changePassword: document.getElementById('changePassword'),
  changeStatus: document.getElementById('changeStatus'),
  adminUsersList: document.getElementById('adminUsersList')
};

let availableVoices = [];
let selectedVoiceURI = '';
let isEditMode = false;
let lessons = [];
let videos = [];
let activeSpeakId = 0;
let isPressRecording = false;
let pressRecordStartAt = 0;
let pressRecordStream = null;
let pressRecordAudioContext = null;
let pressRecordSource = null;
let pressRecordProcessor = null;
let pressRecordChunks = [];
let currentAdmin = '';
let settingsSaveTimer = null;
let appSettings = {
  speechRate: 0.9,
  preferredVoice: ''
};
let current = {
  id: null,
  name: '',
  image: '',
  points: [],
  dirty: false
};
let drawHotspotDraft = null;

const DEFAULT_BLOCK_WIDTH_PERCENT = 8;
const DEFAULT_BLOCK_HEIGHT_PERCENT = 6;
const MIN_BLOCK_WIDTH_PERCENT = 3;
const MIN_BLOCK_HEIGHT_PERCENT = 3;
const CLICK_TO_BLOCK_THRESHOLD_PERCENT = 1.2;

const CN_TO_EN_MAP = {
  苹果: 'Apple',
  香蕉: 'Banana',
  橙子: 'Orange',
  梨: 'Pear',
  草莓: 'Strawberry',
  葡萄: 'Grape',
  西瓜: 'Watermelon',
  桃子: 'Peach',
  胡萝卜: 'Carrot',
  土豆: 'Potato',
  西红柿: 'Tomato',
  番茄: 'Tomato',
  黄瓜: 'Cucumber',
  鸡蛋: 'Egg',
  牛奶: 'Milk',
  面包: 'Bread',
  蛋糕: 'Cake',
  香肠: 'Sausage',
  薯片: 'Chips',
  冰淇淋: 'Ice cream',
  船: 'Boat',
  火车: 'Train',
  汽车: 'Car',
  小汽车: 'Car',
  公交车: 'Bus',
  巴士: 'Bus',
  自行车: 'Bike',
  飞机: 'Plane',
  猫: 'Cat',
  狗: 'Dog',
  鸟: 'Bird',
  鱼: 'Fish',
  牛: 'Cow',
  鸡: 'Chicken',
  树: 'Tree',
  你好: 'Hello',
  谢谢: 'Thank you',
  再见: 'Goodbye',
  苹果汁: 'Apple juice',
  玻璃: 'Glass',
  猕猴桃: 'Kiwi',
  奇异果: 'Kiwi',
  哈密瓜: 'Hami melon',
  哈秘密: 'Hami melon',
  菠萝: 'Pineapple',
  凤梨: 'Pineapple',
  我喜欢苹果: 'I like apples.',
  我喜欢香蕉: 'I like bananas.',
  我喜欢蛋糕: 'I like cake.'
};

function setText(node, text, isError = false) {
  if (!node) return;
  node.textContent = text || '';
  node.style.color = isError ? '#b91c1c' : '#64748b';
}

async function requestJSON(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }

  return { response, payload };
}

function showLogin(message = '') {
  dom.adminApp.hidden = true;
  dom.loginPanel.hidden = false;
  setText(dom.loginStatus, message, Boolean(message));
}

function showAdmin() {
  dom.loginPanel.hidden = true;
  dom.adminApp.hidden = false;
  setText(dom.loginStatus, '');
  setText(dom.settingsStatus, '');
}

function isSavedLessonReadOnly() {
  return Boolean(current.id);
}

function speechRate() {
  return Number(dom.speechRate.value || appSettings.speechRate || 0.9);
}

function normalizeSpeakText(text) {
  return String(text || '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeChineseText(text) {
  return String(text || '')
    .trim()
    .replace(/[，。！？、,.!?\s]/g, '');
}

function clampPercent(value) {
  const n = Number(value);
  if (Number.isNaN(n)) return 0;
  if (n < 0) return 0;
  if (n > 100) return 100;
  return n;
}

function normalizePointData(point) {
  if (!point || typeof point !== 'object') return null;
  const text = normalizeSpeakText(point.text);
  if (!text) return null;

  const rawX = Number(point.x);
  const rawY = Number(point.y);
  if (Number.isNaN(rawX) || Number.isNaN(rawY)) return null;

  const hasSize = Number.isFinite(Number(point.w)) && Number.isFinite(Number(point.h));
  const width = Math.max(MIN_BLOCK_WIDTH_PERCENT, clampPercent(hasSize ? Number(point.w) : DEFAULT_BLOCK_WIDTH_PERCENT));
  const height = Math.max(MIN_BLOCK_HEIGHT_PERCENT, clampPercent(hasSize ? Number(point.h) : DEFAULT_BLOCK_HEIGHT_PERCENT));

  let x = clampPercent(rawX);
  let y = clampPercent(rawY);

  if (!hasSize) {
    x -= width / 2;
    y -= height / 2;
  }

  x = clampPercent(x);
  y = clampPercent(y);
  if (x + width > 100) x = Math.max(0, 100 - width);
  if (y + height > 100) y = Math.max(0, 100 - height);

  return {
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    w: Number(width.toFixed(2)),
    h: Number(height.toFixed(2)),
    text
  };
}

function normalizeLessonPoints(points) {
  if (!Array.isArray(points)) return [];
  return points.map((point) => normalizePointData(point)).filter(Boolean);
}

function lookupLocalEnglishByChinese(rawText) {
  const normalized = normalizeChineseText(rawText);
  if (!normalized) return '';
  if (CN_TO_EN_MAP[normalized]) return CN_TO_EN_MAP[normalized];

  const entries = Object.entries(CN_TO_EN_MAP);
  for (const [zh, en] of entries) {
    if (normalized.includes(zh)) return en;
  }
  return '';
}

async function translateChineseToEnglish(rawText) {
  const local = lookupLocalEnglishByChinese(rawText);
  if (local) return local;

  try {
    const { response, payload } = await requestJSON('/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text: String(rawText || '').trim() })
    });
    if (!response.ok) return '';
    return String(payload?.english || '').trim();
  } catch {
    return '';
  }
}

function pickPreferredVoice(voices) {
  const priorities = [
    'Google US English',
    'Microsoft Aria Online (Natural) - English (United States)',
    'Microsoft Jenny Online (Natural) - English (United States)',
    'Samantha',
    'Alex'
  ];
  for (const name of priorities) {
    const found = voices.find((voice) => voice.name === name);
    if (found) return found;
  }
  return voices[0] || null;
}

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  const all = window.speechSynthesis.getVoices();
  const english = all.filter((voice) => (voice.lang || '').toLowerCase().startsWith('en'));
  availableVoices = english.length > 0 ? english : all;
  renderVoiceSelect();
}

function renderVoiceSelect() {
  dom.voiceSelect.innerHTML = '';
  if (availableVoices.length === 0) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = '默认音色';
    dom.voiceSelect.appendChild(option);
    return;
  }

  if (!selectedVoiceURI) {
    const fromSettings = appSettings.preferredVoice
      ? availableVoices.find((voice) => voice.name === appSettings.preferredVoice)
      : null;
    const preferred = fromSettings || pickPreferredVoice(availableVoices);
    selectedVoiceURI = preferred ? preferred.voiceURI : availableVoices[0].voiceURI;
  }

  availableVoices.forEach((voice) => {
    const option = document.createElement('option');
    option.value = voice.voiceURI;
    option.textContent = `${voice.name} (${voice.lang})`;
    option.selected = voice.voiceURI === selectedVoiceURI;
    dom.voiceSelect.appendChild(option);
  });
}

function stopSpeech() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function speakWithBrowserTTS(text) {
  return new Promise((resolve, reject) => {
    if (!('speechSynthesis' in window)) {
      reject(new Error('speechSynthesis not supported'));
      return;
    }

    const normalized = normalizeSpeakText(text);
    if (!normalized) {
      reject(new Error('empty text'));
      return;
    }

    const utterance = new SpeechSynthesisUtterance(normalized);
    const picked = availableVoices.find((voice) => voice.voiceURI === selectedVoiceURI) || pickPreferredVoice(availableVoices);
    utterance.lang = picked?.lang || 'en-US';
    utterance.rate = speechRate();
    if (picked) utterance.voice = picked;

    utterance.onend = () => resolve();
    utterance.onerror = (event) => {
      const code = String(event?.error || '').toLowerCase();
      if (code === 'canceled' || code === 'interrupted') {
        resolve();
        return;
      }
      reject(new Error(code ? `tts error: ${code}` : 'tts error'));
    };

    stopSpeech();
    window.setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch (error) {
        reject(error instanceof Error ? error : new Error('tts speak failed'));
      }
    }, 60);
  });
}

function speakWithOnlineAudio(text) {
  const normalized = normalizeSpeakText(text);
  const audioUrl = `https://dict.youdao.com/dictvoice?type=2&audio=${encodeURIComponent(normalized)}`;
  const audio = new Audio(audioUrl);
  audio.playbackRate = speechRate();
  return audio.play();
}

async function speak(text) {
  const speakId = ++activeSpeakId;

  try {
    await speakWithBrowserTTS(text);
    if (speakId !== activeSpeakId) return;
  } catch {
    if (speakId !== activeSpeakId) return;
    try {
      await speakWithOnlineAudio(text);
      if (speakId !== activeSpeakId) return;
    } catch {
      if (speakId !== activeSpeakId) return;
      alert('朗读失败，请尝试切换音色后重试。');
    }
  }
}

async function handleChineseToEnglishSpeak(rawText) {
  const english = await translateChineseToEnglish(rawText);
  if (!english) {
    setText(dom.cnSpeakStatus, '没有匹配到词语，请再说一次或手动输入。', true);
    setText(dom.cnSpeakResult, '');
    return;
  }

  setText(dom.cnSpeakStatus, '识别成功，正在朗读英文。');
  setText(dom.cnSpeakResult, `${rawText} -> ${english}`);
  await speak(english);
}

function setPressRecordButton(isRecording) {
  if (!dom.cnSpeakBtn) return;
  dom.cnSpeakBtn.classList.toggle('is-recording', isRecording);
  dom.cnSpeakBtn.textContent = isRecording ? '松开结束录音' : '按住说中文';
}

function joinFloatChunks(chunks) {
  let totalLength = 0;
  chunks.forEach((chunk) => {
    totalLength += chunk.length;
  });
  const merged = new Float32Array(totalLength);
  let offset = 0;
  chunks.forEach((chunk) => {
    merged.set(chunk, offset);
    offset += chunk.length;
  });
  return merged;
}

function downsampleBuffer(input, inputRate, outputRate) {
  if (outputRate >= inputRate) return input;
  const ratio = inputRate / outputRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);
  let inputOffset = 0;

  for (let i = 0; i < outputLength; i += 1) {
    const nextOffset = Math.min(input.length, Math.round((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = inputOffset; j < nextOffset; j += 1) {
      sum += input[j];
      count += 1;
    }
    output[i] = count > 0 ? sum / count : 0;
    inputOffset = nextOffset;
  }
  return output;
}

function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset, value) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  samples.forEach((sample) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  });
  return new Uint8Array(buffer);
}

function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function releasePressRecordResources() {
  if (pressRecordProcessor) {
    pressRecordProcessor.onaudioprocess = null;
    pressRecordProcessor.disconnect();
    pressRecordProcessor = null;
  }
  if (pressRecordSource) {
    pressRecordSource.disconnect();
    pressRecordSource = null;
  }
  if (pressRecordStream) {
    pressRecordStream.getTracks().forEach((track) => track.stop());
    pressRecordStream = null;
  }
  if (pressRecordAudioContext) {
    try {
      await pressRecordAudioContext.close();
    } catch {}
    pressRecordAudioContext = null;
  }
}

async function recognizeChineseByAudio(audioBase64) {
  return recognizeChineseByAudioWithFormat(audioBase64, 'wav');
}

async function recognizeChineseByAudioWithFormat(audioBase64, audioFormat = 'wav') {
  const { response, payload } = await requestJSON('/api/speech/recognize', {
    method: 'POST',
    body: JSON.stringify({
      audioBase64,
      audioFormat,
      sampleRate: 16000
    })
  });

  if (!response.ok) {
    throw new Error(String(payload?.error || '语音识别失败，请稍后重试。'));
  }
  return String(payload?.text || '').trim();
}

function resolveAudioFormat(file) {
  const mime = String(file?.type || '').toLowerCase();
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('amr')) return 'amr';
  if (mime.includes('m4a') || mime.includes('mp4') || mime.includes('aac')) return 'm4a';
  if (mime.includes('silk')) return 'silk';

  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.wav')) return 'wav';
  if (name.endsWith('.mp3')) return 'mp3';
  if (name.endsWith('.amr')) return 'amr';
  if (name.endsWith('.m4a') || name.endsWith('.aac') || name.endsWith('.mp4')) return 'm4a';
  if (name.endsWith('.sil') || name.endsWith('.silk')) return 'silk';
  return 'wav';
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read file failed'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const splitIndex = dataUrl.indexOf(',');
      if (splitIndex < 0) {
        reject(new Error('invalid data url'));
        return;
      }
      resolve(dataUrl.slice(splitIndex + 1));
    };
    reader.readAsDataURL(file);
  });
}

async function captureAudioAndRecognize() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'audio/*';
  input.setAttribute('capture', 'user');

  await new Promise((resolve) => {
    input.onchange = () => resolve();
    input.click();
  });

  const file = input.files && input.files[0];
  if (!file) return;

  if (file.size > 4 * 1024 * 1024) {
    setText(dom.cnSpeakStatus, '录音文件过大，请缩短录音后重试。', true);
    return;
  }

  try {
    setText(dom.cnSpeakStatus, '识别中，请稍候...');
    const format = resolveAudioFormat(file);
    const audioBase64 = await readFileAsBase64(file);
    const transcript = await recognizeChineseByAudioWithFormat(audioBase64, format);

    if (!transcript) {
      setText(dom.cnSpeakStatus, '没有识别到中文，请再试一次。', true);
      setText(dom.cnSpeakResult, '');
      return;
    }

    setText(dom.cnSpeakStatus, `识别到中文：${transcript}`);
    await handleChineseToEnglishSpeak(transcript);
  } catch (error) {
    console.error(error);
    setText(dom.cnSpeakStatus, String(error?.message || '语音识别失败，请稍后重试。'), true);
  }
}

async function startPressRecord() {
  if (isPressRecording) return;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!navigator.mediaDevices?.getUserMedia || !AudioCtx) {
    setText(dom.cnSpeakStatus, '当前设备不支持录音，请改用手动输入。', true);
    return;
  }

  try {
    pressRecordStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });

    pressRecordAudioContext = new AudioCtx();
    if (pressRecordAudioContext.state === 'suspended') {
      await pressRecordAudioContext.resume();
    }

    pressRecordSource = pressRecordAudioContext.createMediaStreamSource(pressRecordStream);
    pressRecordProcessor = pressRecordAudioContext.createScriptProcessor(4096, 1, 1);
    pressRecordChunks = [];

    pressRecordProcessor.onaudioprocess = (event) => {
      if (!isPressRecording) return;
      const input = event.inputBuffer.getChannelData(0);
      pressRecordChunks.push(new Float32Array(input));
    };

    pressRecordSource.connect(pressRecordProcessor);
    pressRecordProcessor.connect(pressRecordAudioContext.destination);

    isPressRecording = true;
    pressRecordStartAt = Date.now();
    setPressRecordButton(true);
    setText(dom.cnSpeakStatus, '录音中，松开后自动识别中文。');
    setText(dom.cnSpeakResult, '');
  } catch (error) {
    console.error(error);
    await releasePressRecordResources();
    setPressRecordButton(false);
    setText(dom.cnSpeakStatus, '麦克风启动失败，请检查浏览器麦克风权限。', true);
  }
}

async function stopPressRecord(cancelled = false) {
  if (!isPressRecording) return;

  isPressRecording = false;
  setPressRecordButton(false);

  const duration = Date.now() - pressRecordStartAt;
  const sampleRate = pressRecordAudioContext?.sampleRate || 16000;
  const chunks = pressRecordChunks.slice();
  pressRecordChunks = [];

  await releasePressRecordResources();

  if (cancelled) {
    setText(dom.cnSpeakStatus, '已取消录音。');
    return;
  }

  if (duration < 350 || chunks.length === 0) {
    setText(dom.cnSpeakStatus, '录音时间太短，请按住说完整一点。', true);
    return;
  }

  try {
    setText(dom.cnSpeakStatus, '识别中，请稍候...');
    const merged = joinFloatChunks(chunks);
    const downsampled = downsampleBuffer(merged, sampleRate, 16000);
    const wavBytes = encodeWav(downsampled, 16000);
    const transcript = await recognizeChineseByAudio(bytesToBase64(wavBytes));

    if (!transcript) {
      setText(dom.cnSpeakStatus, '没有识别到中文，请再试一次。', true);
      setText(dom.cnSpeakResult, '');
      return;
    }

    setText(dom.cnSpeakStatus, `识别到中文：${transcript}`);
    await handleChineseToEnglishSpeak(transcript);
  } catch (error) {
    console.error(error);
    setText(dom.cnSpeakStatus, String(error?.message || '语音识别失败，请稍后重试。'), true);
  }
}

function bindPressRecordEvents() {
  if (!dom.cnSpeakBtn) return;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const supportRealtimeRecord = Boolean(navigator.mediaDevices?.getUserMedia && AudioCtx);

  if (!supportRealtimeRecord) {
    dom.cnSpeakBtn.textContent = '点击录音识别';
    dom.cnSpeakBtn.addEventListener('click', () => {
      void captureAudioAndRecognize();
    });
    setText(dom.cnSpeakStatus, '当前浏览器不支持按住录音，已切换为系统录音识别模式。');
    return;
  }

  let pointerActive = false;
  let pointerId = null;

  const start = (event) => {
    event.preventDefault();
    if (pointerActive) return;
    pointerActive = true;
    pointerId = typeof event.pointerId === 'number' ? event.pointerId : null;
    if (pointerId !== null && typeof dom.cnSpeakBtn.setPointerCapture === 'function') {
      try {
        dom.cnSpeakBtn.setPointerCapture(pointerId);
      } catch {}
    }
    void startPressRecord();
  };

  const stop = (event, cancelled = false) => {
    if (!pointerActive) return;
    if (pointerId !== null && typeof event?.pointerId === 'number' && event.pointerId !== pointerId) return;
    event?.preventDefault?.();
    pointerActive = false;
    pointerId = null;
    void stopPressRecord(cancelled);
  };

  if ('PointerEvent' in window) {
    dom.cnSpeakBtn.addEventListener('pointerdown', start);
    dom.cnSpeakBtn.addEventListener('pointerup', (event) => stop(event, false));
    dom.cnSpeakBtn.addEventListener('pointercancel', (event) => stop(event, true));
  } else {
    dom.cnSpeakBtn.addEventListener(
      'touchstart',
      (event) => {
        start(event);
      },
      { passive: false }
    );
    dom.cnSpeakBtn.addEventListener(
      'touchend',
      (event) => {
        stop(event, false);
      },
      { passive: false }
    );
    dom.cnSpeakBtn.addEventListener(
      'touchcancel',
      (event) => {
        stop(event, true);
      },
      { passive: false }
    );
    dom.cnSpeakBtn.addEventListener('mousedown', start);
    window.addEventListener('mouseup', (event) => stop(event, false));
  }

  dom.cnSpeakBtn.addEventListener('contextmenu', (event) => event.preventDefault());
}

function cloneLessons(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadLessonsFromServer() {
  const { response, payload } = await requestJSON('/api/lessons', { method: 'GET' });
  if (!response.ok) throw new Error(payload?.error || '加载复习卡失败');
  const source = Array.isArray(payload?.lessons) ? payload.lessons : [];
  lessons = source.map((lesson) => ({
    ...lesson,
    points: normalizeLessonPoints(lesson?.points)
  }));
}

async function saveLessonsToServer() {
  const { response, payload } = await requestJSON('/api/lessons', {
    method: 'POST',
    body: JSON.stringify({ lessons })
  });

  if (response.status === 401) {
    showLogin('登录状态已失效，请重新登录。');
    return false;
  }

  if (!response.ok) {
    alert(payload?.error || '保存失败，请稍后重试。');
    return false;
  }

  return true;
}

async function loadVideosFromServer() {
  const { response, payload } = await requestJSON('/api/videos', { method: 'GET' });
  if (!response.ok) throw new Error(payload?.error || '加载视频列表失败');
  videos = Array.isArray(payload?.videos) ? payload.videos : [];
}

async function saveVideosToServer() {
  const { response, payload } = await requestJSON('/api/videos', {
    method: 'POST',
    body: JSON.stringify({ videos })
  });

  if (response.status === 401) {
    showLogin('登录状态已失效，请重新登录。');
    return false;
  }

  if (!response.ok) {
    alert(payload?.error || '视频保存失败，请稍后重试。');
    return false;
  }
  return true;
}

async function validateVideoInput(url, title = '') {
  const { response, payload } = await requestJSON('/api/videos/validate', {
    method: 'POST',
    body: JSON.stringify({ url, title })
  });

  if (response.status === 401) {
    showLogin('登录状态已失效，请重新登录。');
    return null;
  }

  if (!response.ok) {
    setText(dom.videoFormStatus, payload?.error || '视频链接校验失败', true);
    return null;
  }
  return payload?.video || null;
}

function clearVideoPreview() {
  if (dom.videoPreviewFrame) dom.videoPreviewFrame.src = '';
  if (dom.videoPreviewTitle) dom.videoPreviewTitle.textContent = '请先输入链接并点击“测试播放”。';
  if (dom.videoPreviewOpen) {
    dom.videoPreviewOpen.href = '#';
    dom.videoPreviewOpen.classList.add('is-disabled');
  }
}

function renderVideoPreview(video) {
  if (!video) {
    clearVideoPreview();
    return;
  }
  if (dom.videoPreviewFrame) dom.videoPreviewFrame.src = String(video.embedUrl || '');
  if (dom.videoPreviewTitle) dom.videoPreviewTitle.textContent = `测试中：${video.title || '英文视频'}`;
  if (dom.videoPreviewOpen) {
    dom.videoPreviewOpen.href = String(video.sourceUrl || '#');
    dom.videoPreviewOpen.classList.toggle('is-disabled', !video.sourceUrl);
  }
}

async function testVideoFromForm() {
  const sourceUrl = String(dom.videoUrlInput?.value || '').trim();
  const title = String(dom.videoTitleInput?.value || '').trim();
  if (!sourceUrl) {
    setText(dom.videoFormStatus, '请先输入视频链接或 iframe 代码。', true);
    return;
  }

  setText(dom.videoFormStatus, '正在测试链接...');
  const tested = await validateVideoInput(sourceUrl, title);
  if (!tested) return;

  renderVideoPreview(tested);
  setText(dom.videoFormStatus, '测试通过，可以保存。');
}

function renderVideoList() {
  if (!dom.videoListAdmin) return;
  dom.videoListAdmin.innerHTML = '';

  if (videos.length === 0) {
    dom.videoListAdmin.textContent = '还没有保存的视频。';
    return;
  }

  videos
    .slice()
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .forEach((video) => {
      const item = document.createElement('div');
      item.className = 'lesson-item';

      const head = document.createElement('div');
      head.className = 'lesson-head';
      head.textContent = video.title || '英文视频';

      const meta = document.createElement('div');
      meta.className = 'lesson-meta';
      const p = Number(video.page || 1);
      const cid = Number(video.cid || 0);
      meta.textContent = `B站 · P${p}${cid > 0 ? ` · CID ${cid}` : ''} · ${new Date(video.updatedAt || Date.now()).toLocaleString()}`;

      const actions = document.createElement('div');
      actions.className = 'lesson-actions';

      const testBtn = document.createElement('button');
      testBtn.className = 'lesson-btn';
      testBtn.type = 'button';
      testBtn.textContent = '测试播放';
      testBtn.addEventListener('click', () => {
        renderVideoPreview(video);
        setText(dom.videoFormStatus, '已加载测试播放器。');
      });

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'lesson-btn delete';
      deleteBtn.type = 'button';
      deleteBtn.textContent = '删除';
      deleteBtn.addEventListener('click', () => {
        void deleteVideo(video.id);
      });

      actions.append(testBtn, deleteBtn);
      item.append(head, meta, actions);
      dom.videoListAdmin.appendChild(item);
    });
}

async function deleteVideo(id) {
  if (!window.confirm('确定删除这个视频吗？')) return;

  const snapshot = JSON.parse(JSON.stringify(videos));
  videos = videos.filter((item) => item.id !== id);
  if (!(await saveVideosToServer())) {
    videos = snapshot;
    return;
  }

  await loadVideosFromServer();
  renderVideoList();
  setText(dom.videoFormStatus, '视频已删除。');
}

async function saveVideoFromForm(event) {
  event.preventDefault();
  const sourceUrl = String(dom.videoUrlInput?.value || '').trim();
  const titleInput = String(dom.videoTitleInput?.value || '').trim();

  if (!sourceUrl) {
    setText(dom.videoFormStatus, '请先输入视频链接或 iframe 代码。', true);
    return;
  }

  setText(dom.videoFormStatus, '正在校验并保存...');
  const validated = await validateVideoInput(sourceUrl, titleInput);
  if (!validated) return;

  const snapshot = JSON.parse(JSON.stringify(videos));
  const now = Date.now();
  const dedupe = videos.find(
    (item) =>
      item.bvid === validated.bvid &&
      Number(item.page || 1) === Number(validated.page || 1) &&
      Number(item.cid || 0) === Number(validated.cid || 0)
  );

  if (dedupe) {
    if (!window.confirm('该视频已存在，是否更新标题和链接？')) {
      setText(dom.videoFormStatus, '已取消保存。');
      return;
    }
    dedupe.title = validated.title || dedupe.title;
    dedupe.sourceUrl = validated.sourceUrl;
    dedupe.embedUrl = validated.embedUrl;
    dedupe.platform = validated.platform;
    dedupe.bvid = validated.bvid;
    dedupe.aid = Number(validated.aid || 0);
    dedupe.cid = Number(validated.cid || 0);
    dedupe.page = validated.page;
    dedupe.updatedAt = now;
  } else {
    videos.unshift({
      id: `video-${now}`,
      title: validated.title || `B站英文视频 ${validated.bvid} P${validated.page}`,
      sourceUrl: validated.sourceUrl,
      embedUrl: validated.embedUrl,
      platform: validated.platform,
      bvid: validated.bvid,
      aid: Number(validated.aid || 0),
      cid: Number(validated.cid || 0),
      page: validated.page,
      createdAt: now,
      updatedAt: now
    });
  }

  if (!(await saveVideosToServer())) {
    videos = snapshot;
    return;
  }

  await loadVideosFromServer();
  renderVideoPreview(validated);
  renderVideoList();
  setText(dom.videoFormStatus, '视频已保存到访客端。');
  if (dom.videoForm) dom.videoForm.reset();
}

function applySettingsToControls() {
  const rate = Number(appSettings.speechRate || 0.9);
  dom.speechRate.value = String(rate);
  dom.speechRateValue.textContent = `${rate.toFixed(2)}x`;
  selectedVoiceURI = '';
  renderVoiceSelect();
}

async function loadSettingsFromServer() {
  const { response, payload } = await requestJSON('/api/settings', { method: 'GET' });
  if (!response.ok) throw new Error(payload?.error || '加载语音设置失败');
  appSettings = {
    speechRate: Number(payload?.speechRate || 0.9),
    preferredVoice: String(payload?.preferredVoice || '')
  };
  applySettingsToControls();
}

async function saveSettingsToServer() {
  const selected = availableVoices.find((voice) => voice.voiceURI === selectedVoiceURI);
  const nextSettings = {
    speechRate: Number(dom.speechRate.value || 0.9),
    preferredVoice: selected?.name || ''
  };

  const { response, payload } = await requestJSON('/api/admin/settings', {
    method: 'POST',
    body: JSON.stringify(nextSettings)
  });

  if (response.status === 401) {
    showLogin('登录状态已失效，请重新登录。');
    return;
  }

  if (!response.ok) {
    setText(dom.settingsStatus, payload?.error || '语音设置保存失败', true);
    return;
  }

  appSettings = {
    speechRate: Number(payload?.settings?.speechRate || nextSettings.speechRate || 0.9),
    preferredVoice: String(payload?.settings?.preferredVoice || nextSettings.preferredVoice || '')
  };
  setText(dom.settingsStatus, '语音设置已保存');
}

function scheduleSaveSettings() {
  if (settingsSaveTimer) window.clearTimeout(settingsSaveTimer);
  settingsSaveTimer = window.setTimeout(() => {
    void saveSettingsToServer();
  }, 260);
}

function refreshCurrentTitle() {
  if (current.id) {
    dom.currentLessonText.textContent = `当前：${current.name}（已保存，只读）`;
  } else {
    dom.currentLessonText.textContent = `当前：未保存草稿${current.dirty ? ' · 未保存修改' : ''}`;
  }
  refreshActionLocks();
}

function refreshActionLocks() {
  const readOnly = isSavedLessonReadOnly();
  dom.weeklyImageInput.disabled = readOnly;
  dom.toggleEditBtn.disabled = readOnly;
  dom.saveLessonBtn.disabled = readOnly;
  dom.undoLastPointBtn.disabled = readOnly;
  dom.clearPointsBtn.disabled = readOnly;

  if (dom.uploadImageLabel) {
    dom.uploadImageLabel.classList.toggle('is-disabled', readOnly);
  }

  if (readOnly && isEditMode) {
    setMode(false);
  }
}

function updatePoster(imageData) {
  dom.themePoster.src = imageData || DEFAULT_IMAGE;
}

function resizeImageIfNeeded(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read file failed'));
    reader.onload = () => {
      const source = typeof reader.result === 'string' ? reader.result : '';
      if (!source) {
        reject(new Error('empty image'));
        return;
      }

      const image = new Image();
      image.onerror = () => resolve(source);
      image.onload = () => {
        const maxEdge = 1600;
        const width = image.width || 1;
        const height = image.height || 1;
        const ratio = Math.min(1, maxEdge / Math.max(width, height));
        const targetWidth = Math.max(1, Math.round(width * ratio));
        const targetHeight = Math.max(1, Math.round(height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(source);
          return;
        }

        ctx.drawImage(image, 0, 0, targetWidth, targetHeight);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      image.src = source;
    };
    reader.readAsDataURL(file);
  });
}

function renderPoints() {
  current.points = normalizeLessonPoints(current.points);
  dom.hotspotsLayer.innerHTML = '';
  current.points.forEach((point, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `hotspot ${isEditMode ? 'editing' : ''}`;
    button.style.left = `${point.x}%`;
    button.style.top = `${point.y}%`;
    button.style.width = `${point.w}%`;
    button.style.height = `${point.h}%`;
    button.title = isEditMode ? `${point.text}（双击删除）` : point.text;
    button.setAttribute('aria-label', `点读块 ${index + 1}: ${point.text}`);

    button.addEventListener('click', (event) => {
      event.stopPropagation();
      speak(point.text);
    });

    button.addEventListener('dblclick', (event) => {
      if (!isEditMode) return;
      event.stopPropagation();
      current.points.splice(index, 1);
      current.dirty = true;
      renderPoints();
      refreshCurrentTitle();
    });

    dom.hotspotsLayer.appendChild(button);
  });
}

function getLayerPercentPosition(event) {
  const rect = dom.hotspotsLayer.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;
  return { x: clampPercent(x), y: clampPercent(y) };
}

function renderDraftHotspot(startX, startY, endX, endY) {
  if (!drawHotspotDraft?.element) return;
  const left = Math.min(startX, endX);
  const top = Math.min(startY, endY);
  const width = Math.abs(endX - startX);
  const height = Math.abs(endY - startY);

  drawHotspotDraft.element.style.left = `${left}%`;
  drawHotspotDraft.element.style.top = `${top}%`;
  drawHotspotDraft.element.style.width = `${width}%`;
  drawHotspotDraft.element.style.height = `${height}%`;
}

function cleanupDraftHotspot() {
  if (drawHotspotDraft?.element?.parentNode) {
    drawHotspotDraft.element.parentNode.removeChild(drawHotspotDraft.element);
  }
  drawHotspotDraft = null;
}

function createPointByArea(startX, startY, endX, endY, text) {
  let left = Math.min(startX, endX);
  let top = Math.min(startY, endY);
  let width = Math.abs(endX - startX);
  let height = Math.abs(endY - startY);

  if (width < CLICK_TO_BLOCK_THRESHOLD_PERCENT || height < CLICK_TO_BLOCK_THRESHOLD_PERCENT) {
    width = DEFAULT_BLOCK_WIDTH_PERCENT;
    height = DEFAULT_BLOCK_HEIGHT_PERCENT;
    left = startX - width / 2;
    top = startY - height / 2;
  }

  return normalizePointData({ x: left, y: top, w: width, h: height, text });
}

function startDrawHotspot(event) {
  if (isSavedLessonReadOnly()) return;
  if (!isEditMode) return;
  if (event.target !== dom.hotspotsLayer) return;
  if (typeof event.button === 'number' && event.button !== 0) return;

  const position = getLayerPercentPosition(event);
  if (!position) return;
  event.preventDefault();

  const preview = document.createElement('div');
  preview.className = 'hotspot editing draft';
  dom.hotspotsLayer.appendChild(preview);

  drawHotspotDraft = {
    pointerId: typeof event.pointerId === 'number' ? event.pointerId : null,
    startX: position.x,
    startY: position.y,
    currentX: position.x,
    currentY: position.y,
    element: preview
  };
  renderDraftHotspot(position.x, position.y, position.x, position.y);
}

function moveDrawHotspot(event) {
  if (!drawHotspotDraft) return;
  if (drawHotspotDraft.pointerId !== null && event.pointerId !== drawHotspotDraft.pointerId) return;

  const position = getLayerPercentPosition(event);
  if (!position) return;
  drawHotspotDraft.currentX = position.x;
  drawHotspotDraft.currentY = position.y;
  renderDraftHotspot(drawHotspotDraft.startX, drawHotspotDraft.startY, position.x, position.y);
}

function finishDrawHotspot(event) {
  if (!drawHotspotDraft) return;
  if (drawHotspotDraft.pointerId !== null && event.pointerId !== drawHotspotDraft.pointerId) return;

  event.preventDefault();
  const startX = drawHotspotDraft.startX;
  const startY = drawHotspotDraft.startY;
  const endX = drawHotspotDraft.currentX;
  const endY = drawHotspotDraft.currentY;
  cleanupDraftHotspot();

  const text = window.prompt('请输入这个点读区域要朗读的英文单词或句子：');
  if (!text) return;
  const cleaned = normalizeSpeakText(text);
  if (!cleaned) return;

  const next = createPointByArea(startX, startY, endX, endY, cleaned);
  if (!next) return;

  current.points.push(next);
  current.dirty = true;
  renderPoints();
  refreshCurrentTitle();
}

function cancelDrawHotspot(event) {
  if (!drawHotspotDraft) return;
  if (drawHotspotDraft.pointerId !== null && event?.pointerId !== drawHotspotDraft.pointerId) return;
  cleanupDraftHotspot();
}

function addPointFallbackFromClick(event) {
  if ('PointerEvent' in window) return;
  if (isSavedLessonReadOnly()) return;
  if (!isEditMode) return;
  if (event.target !== dom.hotspotsLayer) return;

  const position = getLayerPercentPosition(event);
  if (!position) return;
  const text = window.prompt('请输入这个点读区域要朗读的英文单词或句子：');
  if (!text) return;
  const cleaned = normalizeSpeakText(text);
  if (!cleaned) return;

  const next = createPointByArea(position.x, position.y, position.x, position.y, cleaned);
  if (!next) return;
  current.points.push(next);
  current.dirty = true;
  renderPoints();
  refreshCurrentTitle();
}

function setMode(editMode) {
  isEditMode = editMode;
  if (!isEditMode) cleanupDraftHotspot();
  dom.toggleEditBtn.textContent = isEditMode ? '退出编辑点读块' : '进入编辑点读块';
  dom.modeText.textContent = isEditMode
    ? '当前模式：编辑模式（拖拽框选点读区域）'
    : '当前模式：点读模式（点击点读区域朗读）';
  renderPoints();
}

function renderLessonList() {
  dom.lessonList.innerHTML = '';
  if (lessons.length === 0) {
    dom.lessonList.textContent = '还没有保存的复习卡。';
    return;
  }

  lessons
    .slice()
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .forEach((lesson) => {
      const item = document.createElement('div');
      item.className = 'lesson-item';

      const head = document.createElement('div');
      head.className = 'lesson-head';
      head.textContent = lesson.name;

      const meta = document.createElement('div');
      meta.className = 'lesson-meta';
      const count = Array.isArray(lesson.points) ? lesson.points.length : 0;
      meta.textContent = `点读块 ${count} 个 · ${new Date(lesson.updatedAt).toLocaleString()}`;

      const actions = document.createElement('div');
      actions.className = 'lesson-actions';

      const openBtn = document.createElement('button');
      openBtn.className = 'lesson-btn';
      openBtn.type = 'button';
      openBtn.textContent = '打开';
      openBtn.addEventListener('click', () => openLesson(lesson.id));

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'lesson-btn delete';
      deleteBtn.type = 'button';
      deleteBtn.textContent = '删除';
      deleteBtn.addEventListener('click', () => {
        void deleteLesson(lesson.id);
      });

      actions.append(openBtn, deleteBtn);
      item.append(head, meta, actions);
      dom.lessonList.appendChild(item);
    });
}

function openLesson(id) {
  const lesson = lessons.find((item) => item.id === id);
  if (!lesson) return;

  current = {
    id: lesson.id,
    name: lesson.name,
    image: lesson.image,
    points: normalizeLessonPoints(lesson.points || []),
    dirty: false
  };

  updatePoster(current.image);
  setMode(false);
  renderPoints();
  refreshCurrentTitle();
}

async function deleteLesson(id) {
  if (!window.confirm('确定删除这个复习卡吗？')) return;

  const snapshot = cloneLessons(lessons);
  lessons = lessons.filter((item) => item.id !== id);
  if (!(await saveLessonsToServer())) {
    lessons = snapshot;
    return;
  }

  renderLessonList();
  if (current.id === id) newDraft();
}

function newDraft() {
  current = { id: null, name: '', image: '', points: [], dirty: false };
  updatePoster('');
  setMode(false);
  renderPoints();
  refreshCurrentTitle();
  dom.weeklyImageInput.value = '';
}

async function saveCurrentLesson() {
  if (isSavedLessonReadOnly()) {
    alert('已保存复习卡不支持编辑，请新建空白草稿后再编辑。');
    return;
  }

  if (!current.image) {
    alert('请先上传图片再保存。');
    return;
  }

  const suggestedName = current.name || `复习卡 ${new Date().toLocaleDateString()}`;
  const nameInput = window.prompt('请输入复习卡名称：', suggestedName);
  if (!nameInput) return;

  const name = nameInput.trim();
  if (!name) return;

  const now = Date.now();
  const snapshot = cloneLessons(lessons);

  const lesson = {
    id: `lesson-${now}`,
    name,
    image: current.image,
    points: normalizeLessonPoints(current.points),
    createdAt: now,
    updatedAt: now
  };
  lessons.push(lesson);

  if (!(await saveLessonsToServer())) {
    lessons = snapshot;
    return;
  }

  current.id = lesson.id;
  current.name = name;
  current.dirty = false;
  renderLessonList();
  refreshCurrentTitle();
  alert('已保存复习卡（服务器已持久化）。');
}

async function loadAdminUsers() {
  const { response, payload } = await requestJSON('/api/admin/users', { method: 'GET' });
  if (response.status === 401) {
    showLogin('登录状态已失效，请重新登录。');
    return;
  }
  if (!response.ok) {
    throw new Error(payload?.error || '加载管理员列表失败');
  }

  const users = Array.isArray(payload?.users) ? payload.users : [];
  dom.adminUsersList.innerHTML = '';
  dom.changeUsername.innerHTML = '';

  users.forEach((user) => {
    const item = document.createElement('div');
    item.className = 'admin-user-item';
    item.textContent = `${user.username}（更新于 ${new Date(user.updatedAt).toLocaleString()}）`;
    dom.adminUsersList.appendChild(item);

    const option = document.createElement('option');
    option.value = user.username;
    option.textContent = user.username;
    dom.changeUsername.appendChild(option);
  });
}

async function handleCreateAdmin(event) {
  event.preventDefault();
  const username = String(dom.createUsername.value || '').trim();
  const password = String(dom.createPassword.value || '');

  const { response, payload } = await requestJSON('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });

  if (response.status === 401) {
    showLogin('登录状态已失效，请重新登录。');
    return;
  }

  if (!response.ok) {
    setText(dom.createStatus, payload?.error || '创建失败', true);
    return;
  }

  dom.createAdminForm.reset();
  setText(dom.createStatus, '创建成功');
  await loadAdminUsers();
}

async function handleChangePassword(event) {
  event.preventDefault();
  const username = String(dom.changeUsername.value || '').trim();
  const newPassword = String(dom.changePassword.value || '');

  const { response, payload } = await requestJSON('/api/admin/change-password', {
    method: 'POST',
    body: JSON.stringify({ username, newPassword })
  });

  if (response.status === 401) {
    showLogin('登录状态已失效，请重新登录。');
    return;
  }

  if (!response.ok) {
    setText(dom.changeStatus, payload?.error || '修改失败', true);
    return;
  }

  dom.changePassword.value = '';
  setText(dom.changeStatus, '密码已更新');
  await loadAdminUsers();
}

async function login(username, password) {
  const { response, payload } = await requestJSON('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });

  if (!response.ok) {
    setText(dom.loginStatus, payload?.error || '登录失败', true);
    return false;
  }

  currentAdmin = payload?.username || username;
  return true;
}

async function logout() {
  await requestJSON('/api/admin/logout', { method: 'POST', body: JSON.stringify({}) });
  currentAdmin = '';
  showLogin('已退出登录');
}

async function bootAdminData() {
  await loadSettingsFromServer();
  await loadLessonsFromServer();
  await loadVideosFromServer();
  renderLessonList();
  renderVideoList();
  clearVideoPreview();
  newDraft();
  await loadAdminUsers();
}

async function checkAuthAndBoot() {
  const { response, payload } = await requestJSON('/api/admin/me', { method: 'GET' });
  if (!response.ok || !payload?.authenticated) {
    showLogin('请先登录管理员账号');
    return;
  }

  currentAdmin = payload.username || '';
  showAdmin();
  await bootAdminData();
}

function bindImageUpload() {
  dom.weeklyImageInput.addEventListener('change', async (event) => {
    if (isSavedLessonReadOnly()) {
      alert('已保存复习卡不支持编辑，请新建空白草稿后再上传。');
      dom.weeklyImageInput.value = '';
      return;
    }

    const file = event.target.files && event.target.files[0];
    if (!file) return;

    try {
      const result = await resizeImageIfNeeded(file);
      if (!result) return;
      current.image = result;
      current.dirty = true;
      updatePoster(result);
      refreshCurrentTitle();
    } catch (error) {
      console.error(error);
      alert('图片处理失败，请重试。');
    }
  });
}

function bindEvents() {
  dom.loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = String(dom.loginUsername.value || '').trim();
    const password = String(dom.loginPassword.value || '');
    const ok = await login(username, password);
    if (!ok) return;

    showAdmin();
    setText(dom.loginStatus, '');
    dom.loginForm.reset();
    await bootAdminData();
  });

  dom.logoutBtn.addEventListener('click', () => {
    void logout();
  });

  dom.toggleEditBtn.addEventListener('click', () => {
    if (isSavedLessonReadOnly()) {
      alert('已保存复习卡不能编辑，只能删除。');
      return;
    }
    setMode(!isEditMode);
  });

  dom.saveLessonBtn.addEventListener('click', () => {
    void saveCurrentLesson();
  });

  dom.newDraftBtn.addEventListener('click', () => {
    if (current.dirty && !window.confirm('当前有未保存修改，确定新建草稿吗？')) return;
    newDraft();
  });

  dom.undoLastPointBtn.addEventListener('click', () => {
    if (isSavedLessonReadOnly()) {
      alert('已保存复习卡不能编辑，只能删除。');
      return;
    }
    if (current.points.length === 0) {
      alert('当前没有可撤销的点读块。');
      return;
    }
    current.points.pop();
    current.dirty = true;
    renderPoints();
    refreshCurrentTitle();
  });

  dom.clearPointsBtn.addEventListener('click', () => {
    if (isSavedLessonReadOnly()) {
      alert('已保存复习卡不能编辑，只能删除。');
      return;
    }
    if (!window.confirm('确定清空当前点读块吗？')) return;
    current.points = [];
    current.dirty = true;
    renderPoints();
    refreshCurrentTitle();
  });

  if ('PointerEvent' in window) {
    dom.hotspotsLayer.addEventListener('pointerdown', startDrawHotspot);
    window.addEventListener('pointermove', moveDrawHotspot);
    window.addEventListener('pointerup', finishDrawHotspot);
    window.addEventListener('pointercancel', cancelDrawHotspot);
  } else {
    dom.hotspotsLayer.addEventListener('click', addPointFallbackFromClick);
  }
  dom.voiceSelect.addEventListener('change', () => {
    selectedVoiceURI = dom.voiceSelect.value;
    setText(dom.settingsStatus, '语音设置保存中...');
    scheduleSaveSettings();
  });

  dom.speechRate.addEventListener('input', () => {
    dom.speechRateValue.textContent = `${speechRate().toFixed(2)}x`;
    setText(dom.settingsStatus, '语音设置保存中...');
    scheduleSaveSettings();
  });
  dom.stopSpeech.addEventListener('click', stopSpeech);

  setPressRecordButton(false);
  bindPressRecordEvents();
  if (dom.cnManualBtn) {
    dom.cnManualBtn.addEventListener('click', () => {
      const text = String(dom.cnManualInput?.value || '').trim();
      if (!text) {
        setText(dom.cnSpeakStatus, '请先输入中文词语。', true);
        return;
      }
      void handleChineseToEnglishSpeak(text);
    });
  }

  if (dom.videoTestBtn) {
    dom.videoTestBtn.addEventListener('click', () => {
      void testVideoFromForm();
    });
  }

  if (dom.videoForm) {
    dom.videoForm.addEventListener('submit', (event) => {
      void saveVideoFromForm(event);
    });
  }

  dom.createAdminForm.addEventListener('submit', (event) => {
    void handleCreateAdmin(event);
  });

  dom.changePwdForm.addEventListener('submit', (event) => {
    void handleChangePassword(event);
  });
}

async function init() {
  loadVoices();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }
  bindImageUpload();
  bindEvents();
  await checkAuthAndBoot();
}

init().catch((error) => {
  console.error(error);
  alert('初始化失败，请刷新后重试。');
});
