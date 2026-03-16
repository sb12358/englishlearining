const API_LESSONS = '/api/lessons';
const LEGACY_LOCAL_KEY = 'kindergarten-lessons-v1';
const DEFAULT_IMAGE = 'assets/current-week-placeholder.svg';

const dom = {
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
  modeText: document.getElementById('modeText'),
  currentLessonText: document.getElementById('currentLessonText'),
  themePoster: document.getElementById('themePoster'),
  hotspotsLayer: document.getElementById('hotspotsLayer'),
  lessonList: document.getElementById('lessonList')
};

let availableVoices = [];
let selectedVoiceURI = '';
let isEditMode = false;
let lessons = [];
let current = {
  id: null,
  name: '',
  image: '',
  points: [],
  dirty: false
};

function isSavedLessonReadOnly() {
  return Boolean(current.id);
}

function speechRate() {
  return Number(dom.speechRate.value || 0.9);
}

function normalizeSpeakText(text) {
  return String(text || '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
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
    const preferred = pickPreferredVoice(availableVoices);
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
    utterance.onerror = () => reject(new Error('tts error'));

    stopSpeech();
    window.setTimeout(() => window.speechSynthesis.speak(utterance), 60);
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
  try {
    await speakWithBrowserTTS(text);
  } catch {
    try {
      await speakWithOnlineAudio(text);
    } catch {
      alert('朗读失败，请尝试切换音色后重试。');
    }
  }
}

function cloneLessons(value) {
  return JSON.parse(JSON.stringify(value));
}

async function saveLessonsToServer() {
  try {
    const response = await fetch(API_LESSONS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lessons })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return true;
  } catch (error) {
    console.error('save lessons failed:', error);
    alert('保存失败：服务器写入异常，请稍后重试。');
    return false;
  }
}

async function loadLessonsFromServer() {
  try {
    const response = await fetch(API_LESSONS, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    lessons = Array.isArray(payload?.lessons) ? payload.lessons : [];
  } catch (error) {
    console.error('load lessons failed:', error);
    lessons = [];
    alert('加载复习卡失败：无法连接服务器。');
  }
}

function loadLegacyLessons() {
  try {
    const raw = window.localStorage.getItem(LEGACY_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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
  dom.hotspotsLayer.innerHTML = '';
  current.points.forEach((point, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `hotspot ${isEditMode ? 'editing' : ''}`;
    button.style.left = `${point.x}%`;
    button.style.top = `${point.y}%`;
    button.title = isEditMode ? `${point.text}（双击删除）` : point.text;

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

function setMode(editMode) {
  isEditMode = editMode;
  dom.toggleEditBtn.textContent = isEditMode ? '退出编辑点读点' : '进入编辑点读点';
  dom.modeText.textContent = isEditMode
    ? '当前模式：编辑模式（点击图片添加点读点）'
    : '当前模式：点读模式（点击标注点朗读）';
  renderPoints();
}

function addPointFromClick(event) {
  if (isSavedLessonReadOnly()) return;
  if (!isEditMode) return;
  if (event.target !== dom.hotspotsLayer) return;

  const rect = dom.hotspotsLayer.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;

  const text = window.prompt('请输入这个位置要朗读的英文单词或句子：');
  if (!text) return;
  const cleaned = normalizeSpeakText(text);
  if (!cleaned) return;

  current.points.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), text: cleaned });
  current.dirty = true;
  renderPoints();
  refreshCurrentTitle();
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
      meta.textContent = `点读点 ${count} 个 · ${new Date(lesson.updatedAt).toLocaleString()}`;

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
    points: (lesson.points || []).map((point) => ({ ...point })),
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

  if (current.id) {
    const index = lessons.findIndex((item) => item.id === current.id);
    if (index >= 0) {
      lessons[index] = {
        ...lessons[index],
        name,
        image: current.image,
        points: current.points.map((point) => ({ ...point })),
        updatedAt: now
      };
    } else {
      lessons.push({
        id: current.id,
        name,
        image: current.image,
        points: current.points.map((point) => ({ ...point })),
        createdAt: now,
        updatedAt: now
      });
    }
  } else {
    const lesson = {
      id: `lesson-${now}`,
      name,
      image: current.image,
      points: current.points.map((point) => ({ ...point })),
      createdAt: now,
      updatedAt: now
    };
    lessons.push(lesson);
    current.id = lesson.id;
  }

  if (!(await saveLessonsToServer())) {
    lessons = snapshot;
    return;
  }

  current.name = name;
  current.dirty = false;
  renderLessonList();
  refreshCurrentTitle();
  alert('已保存复习卡（服务器已持久化）。');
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
      alert('当前没有可撤销的点读点。');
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
    if (!window.confirm('确定清空当前点读点吗？')) return;
    current.points = [];
    current.dirty = true;
    renderPoints();
    refreshCurrentTitle();
  });

  dom.hotspotsLayer.addEventListener('click', addPointFromClick);
  dom.voiceSelect.addEventListener('change', () => {
    selectedVoiceURI = dom.voiceSelect.value;
  });

  dom.speechRate.addEventListener('input', () => {
    dom.speechRateValue.textContent = `${speechRate().toFixed(2)}x`;
  });

  dom.stopSpeech.addEventListener('click', stopSpeech);
}

async function init() {
  loadVoices();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  await loadLessonsFromServer();
  if (lessons.length === 0) {
    const legacyLessons = loadLegacyLessons();
    if (legacyLessons.length > 0) {
      lessons = legacyLessons;
      const migrated = await saveLessonsToServer();
      if (migrated) {
        alert('已自动迁移你旧版本浏览器里的复习卡到服务器。');
      }
    }
  }
  renderLessonList();
  newDraft();
  bindImageUpload();
  bindEvents();
}

init().catch((error) => {
  console.error(error);
  alert('初始化失败，请刷新后重试。');
});
