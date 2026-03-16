const DEFAULT_IMAGE = 'assets/current-week-placeholder.svg';

const MODULE_CARDS = 'cards';
const MODULE_TRANSLATE = 'translate';
const MODULE_VIDEO = 'video';

const dom = {
  viewerTitle: document.getElementById('viewerTitle'),
  viewerStage: document.querySelector('.viewer-stage'),
  themePoster: document.getElementById('themePoster'),
  hotspotsLayer: document.getElementById('hotspotsLayer'),

  moduleCards: document.getElementById('moduleCards'),
  moduleTranslate: document.getElementById('moduleTranslate'),
  moduleVideo: document.getElementById('moduleVideo'),

  tabCards: document.getElementById('tabCards'),
  tabTranslate: document.getElementById('tabTranslate'),
  tabVideo: document.getElementById('tabVideo'),

  lessonList: document.getElementById('lessonList'),

  cnManualInput: document.getElementById('cnManualInput'),
  cnManualBtn: document.getElementById('cnManualBtn'),
  cnSpeakStatus: document.getElementById('cnSpeakStatus'),
  cnSpeakResult: document.getElementById('cnSpeakResult'),

  videoList: document.getElementById('videoList'),
  videoTitle: document.getElementById('videoTitle'),
  videoFrame: document.getElementById('videoFrame'),
  videoStatus: document.getElementById('videoStatus')
};

let lessons = [];
let videos = [];
let availableVoices = [];
let selectedVoiceURI = '';
let appSettings = {
  speechRate: 0.9,
  preferredVoice: ''
};
let activeSpeakId = 0;
let selectedLessonId = '';
let selectedVideoId = '';
let videoLoadTimer = null;

const DEFAULT_BLOCK_WIDTH_PERCENT = 8;
const DEFAULT_BLOCK_HEIGHT_PERCENT = 6;
const MIN_BLOCK_WIDTH_PERCENT = 3;
const MIN_BLOCK_HEIGHT_PERCENT = 3;

const CN_TO_EN_MAP = {
  苹果: 'Apple',
  香蕉: 'Banana',
  橙子: 'Orange',
  梨: 'Pear',
  草莓: 'Strawberry',
  葡萄: 'Grape',
  西瓜: 'Watermelon',
  桃子: 'Peach',
  菠萝: 'Pineapple',
  凤梨: 'Pineapple',
  猕猴桃: 'Kiwi',
  奇异果: 'Kiwi',
  哈密瓜: 'Hami melon',
  哈秘密: 'Hami melon',
  玻璃: 'Glass',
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
  再见: 'Goodbye'
};

function setTip(node, text, isError = false) {
  if (!node) return;
  node.textContent = text || '';
  node.style.color = isError ? '#dc2626' : '#64748b';
}

function speechRate() {
  const value = Number(appSettings.speechRate || 0.9);
  if (Number.isNaN(value)) return 0.9;
  return Math.min(1.5, Math.max(0.6, value));
}

async function requestJSON(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  let payload = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  return { response, payload };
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
  if (!Array.isArray(voices) || voices.length === 0) return null;

  if (appSettings.preferredVoice) {
    const foundByName = voices.find((voice) => voice.name === appSettings.preferredVoice);
    if (foundByName) return foundByName;
  }

  const priorities = [
    'Google US English',
    'Microsoft Aria Online (Natural) - English (United States)',
    'Samantha',
    'Alex'
  ];

  for (const name of priorities) {
    const found = voices.find((voice) => voice.name === name);
    if (found) return found;
  }

  const usVoice = voices.find((voice) => String(voice.lang || '').toLowerCase().includes('en-us'));
  return usVoice || voices[0];
}

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  const voices = window.speechSynthesis.getVoices();
  const englishVoices = voices.filter((voice) => String(voice.lang || '').toLowerCase().startsWith('en'));
  availableVoices = englishVoices.length > 0 ? englishVoices : voices;
  const preferred = pickPreferredVoice(availableVoices);
  selectedVoiceURI = preferred?.voiceURI || '';
}

function stopSpeech() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function speakWithBrowserTTS(text) {
  return new Promise((resolve, reject) => {
    if (!('speechSynthesis' in window)) {
      reject(new Error('当前浏览器不支持语音朗读。'));
      return;
    }

    const normalized = normalizeSpeakText(text);
    if (!normalized) {
      reject(new Error('朗读文本为空。'));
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
      reject(new Error(code || 'tts_error'));
    };

    stopSpeech();
    window.setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch (error) {
        reject(error instanceof Error ? error : new Error('tts_error'));
      }
    }, 30);
  });
}

async function speak(text, fromTranslateModule = false) {
  const speakId = ++activeSpeakId;
  try {
    await speakWithBrowserTTS(text);
    if (speakId !== activeSpeakId) return;
    if (fromTranslateModule) setTip(dom.cnSpeakStatus, '朗读完成。');
  } catch (error) {
    if (speakId !== activeSpeakId) return;
    const message = String(error?.message || '朗读失败，请稍后重试。');
    if (fromTranslateModule) {
      setTip(dom.cnSpeakStatus, message, true);
    } else {
      window.alert('朗读失败，请稍后重试。');
    }
  }
}

function getSortedLessons(items) {
  return (Array.isArray(items) ? items.slice() : []).sort((a, b) => {
    const aTs = Number(a?.updatedAt || 0);
    const bTs = Number(b?.updatedAt || 0);
    return bTs - aTs;
  });
}

function getVideoEmbedUrl(video) {
  const bvid = String(video?.bvid || '').trim();
  const aid = Math.max(0, Number(video?.aid || 0) || 0);
  const cid = Math.max(0, Number(video?.cid || 0) || 0);
  const page = Math.max(1, Number(video?.page || 1) || 1);
  if (bvid || aid > 0) {
    const params = ['isOutside=true'];
    if (aid > 0) params.push(`aid=${aid}`);
    if (bvid) params.push(`bvid=${encodeURIComponent(bvid)}`);
    if (cid > 0) params.push(`cid=${cid}`);
    params.push(`p=${page}`);
    return `https://player.bilibili.com/player.html?${params.join('&')}`;
  }
  return String(video?.embedUrl || '');
}

function setVideoStatus(text, isError = false) {
  setTip(dom.videoStatus, text, isError);
}

function resetVideoLoadingWatch() {
  if (videoLoadTimer) {
    window.clearTimeout(videoLoadTimer);
    videoLoadTimer = null;
  }
}

function persistSelectedId(key, id) {
  try {
    if (id) window.localStorage.setItem(key, id);
  } catch {}
}

function restoreSelectedId(key, sortedItems) {
  let candidate = '';
  try {
    candidate = window.localStorage.getItem(key) || '';
  } catch {
    candidate = '';
  }

  if (!candidate) return '';
  const found = sortedItems.find((item) => item.id === candidate);
  return found ? found.id : '';
}

function renderHotspots(points) {
  dom.hotspotsLayer.innerHTML = '';

  normalizeLessonPoints(points).forEach((point, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hotspot';
    btn.style.left = `${point.x}%`;
    btn.style.top = `${point.y}%`;
    btn.style.width = `${point.w}%`;
    btn.style.height = `${point.h}%`;
    btn.title = point.text;
    btn.setAttribute('aria-label', `点读区域 ${index + 1}: ${point.text}`);

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      void speak(point.text);
    });

    dom.hotspotsLayer.appendChild(btn);
  });
}

function openLesson(lesson) {
  if (!lesson) return;

  selectedLessonId = lesson.id;
  persistSelectedId('viewerSelectedLessonId', lesson.id);

  dom.viewerTitle.textContent = `当前复习卡：${lesson.name}`;
  dom.themePoster.src = lesson.image || DEFAULT_IMAGE;
  dom.themePoster.alt = lesson.name || '复习图';
  renderHotspots(lesson.points || []);

  const cards = dom.lessonList.querySelectorAll('.lesson-item');
  cards.forEach((item) => {
    item.classList.toggle('is-active', item.getAttribute('data-lesson-id') === lesson.id);
  });
}

function renderLessonList() {
  dom.lessonList.innerHTML = '';
  const sorted = getSortedLessons(lessons);

  if (sorted.length === 0) {
    dom.viewerTitle.textContent = '请选择每周复习开始点读';
    dom.themePoster.src = DEFAULT_IMAGE;
    dom.themePoster.alt = '复习图';
    renderHotspots([]);

    const empty = document.createElement('div');
    empty.className = 'lesson-empty';
    empty.textContent = '暂无可用复习卡，请联系管理员创建。';
    dom.lessonList.appendChild(empty);
    return;
  }

  sorted.forEach((lesson) => {
    const item = document.createElement('article');
    item.className = 'lesson-item list-select-item';
    item.setAttribute('data-lesson-id', lesson.id);
    item.setAttribute('role', 'button');
    item.setAttribute('tabindex', '0');

    const mark = document.createElement('span');
    mark.className = 'select-mark';
    mark.setAttribute('aria-hidden', 'true');

    const content = document.createElement('div');
    content.className = 'select-content';

    const head = document.createElement('div');
    head.className = 'lesson-head';
    head.textContent = lesson.name;

    const meta = document.createElement('div');
    meta.className = 'lesson-meta';
    const count = Array.isArray(lesson.points) ? lesson.points.length : 0;
    const updatedText = lesson.updatedAt ? new Date(lesson.updatedAt).toLocaleString() : '未记录时间';
    meta.textContent = `点读块 ${count} 个 · ${updatedText}`;

    const action = document.createElement('span');
    action.className = 'select-action';
    action.textContent = '打开';

    const selectLesson = () => {
      openLesson(lesson);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    item.addEventListener('click', selectLesson);
    item.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectLesson();
      }
    });

    content.append(head, meta);
    item.append(mark, content, action);
    dom.lessonList.appendChild(item);
  });

  const restoredId = restoreSelectedId('viewerSelectedLessonId', sorted);
  const initial = sorted.find((lesson) => lesson.id === restoredId) || sorted[0];
  openLesson(initial);
}

function openVideo(video, playWithSound = false) {
  if (!video) return;

  selectedVideoId = video.id;
  persistSelectedId('viewerSelectedVideoId', video.id);

  if (dom.videoTitle) dom.videoTitle.textContent = video.title || '英文视频';
  if (dom.videoFrame) {
    const embedUrl = getVideoEmbedUrl(video);
    if (!embedUrl) {
      dom.videoFrame.src = '';
      setVideoStatus('当前视频暂不支持内嵌播放。', true);
    } else {
      const suffix = embedUrl.includes('?') ? '&' : '?';
      const playUrl = playWithSound ? `${embedUrl}${suffix}autoplay=1&muted=0&volume=1` : embedUrl;
      dom.videoFrame.src = playUrl;
      setVideoStatus(playWithSound ? '正在播放...' : '已载入播放器。');
      resetVideoLoadingWatch();
      if (playWithSound) {
        videoLoadTimer = window.setTimeout(() => {
          setVideoStatus('如果仍然没有声音，这是浏览器/播放器的自动播放限制，请点播放器里的音量按钮开启。', true);
        }, 6000);
      }
    }
  }

  const cards = dom.videoList.querySelectorAll('.video-item');
  cards.forEach((item) => {
    item.classList.toggle('is-active', item.getAttribute('data-video-id') === video.id);
  });
}

function renderVideoList() {
  if (!dom.videoList) return;
  dom.videoList.innerHTML = '';

  const sorted = getSortedLessons(videos);
  if (sorted.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lesson-empty';
    empty.textContent = '暂时还没有视频，请等待管理员添加。';
    dom.videoList.appendChild(empty);

    if (dom.videoTitle) dom.videoTitle.textContent = '暂无可播放视频';
    if (dom.videoFrame) {
      dom.videoFrame.src = '';
      setVideoStatus('暂无可播放视频。', true);
    }
    return;
  }

  sorted.forEach((video) => {
    const item = document.createElement('article');
    item.className = 'video-item list-select-item';
    item.setAttribute('data-video-id', video.id);
    item.setAttribute('role', 'button');
    item.setAttribute('tabindex', '0');

    const mark = document.createElement('span');
    mark.className = 'select-mark';
    mark.setAttribute('aria-hidden', 'true');

    const content = document.createElement('div');
    content.className = 'select-content';

    const head = document.createElement('div');
    head.className = 'lesson-head';
    head.textContent = video.title || '英文视频';

    const meta = document.createElement('div');
    meta.className = 'lesson-meta';
    const platform = video.platform === 'bilibili' ? 'B站' : '视频';
    const p = Number(video.page || 1);
    const cid = Number(video.cid || 0);
    const updatedText = video.updatedAt ? new Date(video.updatedAt).toLocaleString() : '未记录时间';
    meta.textContent = `${platform} · P${p}${cid > 0 ? ` · CID ${cid}` : ''} · ${updatedText}`;

    const action = document.createElement('span');
    action.className = 'select-action';
    action.textContent = '播放';

    const playVideo = () => openVideo(video, true);
    item.addEventListener('click', playVideo);
    item.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        playVideo();
      }
    });

    content.append(head, meta);
    item.append(mark, content, action);
    dom.videoList.appendChild(item);
  });

  const restoredId = restoreSelectedId('viewerSelectedVideoId', sorted);
  const initial = sorted.find((video) => video.id === restoredId) || sorted[0];
  openVideo(initial, false);
}

function setActiveModule(moduleName) {
  const cardsActive = moduleName === MODULE_CARDS;
  const translateActive = moduleName === MODULE_TRANSLATE;
  const videoActive = moduleName === MODULE_VIDEO;

  dom.viewerStage.hidden = !cardsActive;
  dom.moduleCards.hidden = !cardsActive;
  dom.moduleTranslate.hidden = !translateActive;
  dom.moduleVideo.hidden = !videoActive;

  dom.tabCards.classList.toggle('is-active', cardsActive);
  dom.tabTranslate.classList.toggle('is-active', translateActive);
  dom.tabVideo.classList.toggle('is-active', videoActive);

  document.body.classList.toggle('mode-cards', cardsActive);
  document.body.classList.toggle('mode-translate', translateActive);
  document.body.classList.toggle('mode-video', videoActive);
}

function bindTabEvents() {
  dom.tabCards?.addEventListener('click', () => setActiveModule(MODULE_CARDS));
  dom.tabTranslate?.addEventListener('click', () => setActiveModule(MODULE_TRANSLATE));
  dom.tabVideo?.addEventListener('click', () => setActiveModule(MODULE_VIDEO));
}

async function handleChineseManualSpeak() {
  const text = String(dom.cnManualInput?.value || '').trim();
  if (!text) {
    setTip(dom.cnSpeakStatus, '请先输入中文词语。', true);
    setTip(dom.cnSpeakResult, '');
    return;
  }

  setTip(dom.cnSpeakStatus, '转换中，请稍候...');
  setTip(dom.cnSpeakResult, '');

  const english = await translateChineseToEnglish(text);
  if (!english) {
    setTip(dom.cnSpeakStatus, '没有匹配到词语，请换个说法试试。', true);
    return;
  }

  setTip(dom.cnSpeakStatus, '转换成功，正在朗读。');
  setTip(dom.cnSpeakResult, `${text} -> ${english}`);
  await speak(english, true);
}

function bindTranslateActions() {
  dom.cnManualBtn?.addEventListener('click', () => {
    void handleChineseManualSpeak();
  });

  dom.cnManualInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleChineseManualSpeak();
    }
  });
}

async function loadSettings() {
  try {
    const { response, payload } = await requestJSON('/api/settings', { method: 'GET' });
    if (!response.ok) return;
    appSettings = {
      speechRate: Number(payload?.speechRate || 0.9),
      preferredVoice: String(payload?.preferredVoice || '')
    };
  } catch {
    appSettings = { speechRate: 0.9, preferredVoice: '' };
  }
}

async function loadLessons() {
  const { response, payload } = await requestJSON('/api/lessons', { method: 'GET' });
  if (!response.ok) throw new Error(payload?.error || '加载复习卡失败');
  const source = Array.isArray(payload?.lessons) ? payload.lessons : [];
  lessons = source.map((lesson) => ({
    ...lesson,
    points: normalizeLessonPoints(lesson?.points)
  }));
}

async function loadVideos() {
  const { response, payload } = await requestJSON('/api/videos', { method: 'GET' });
  if (!response.ok) {
    videos = [];
    return;
  }
  videos = Array.isArray(payload?.videos) ? payload.videos : [];
}

async function init() {
  await loadSettings();
  loadVoices();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  await loadLessons();
  await loadVideos();
  renderLessonList();
  renderVideoList();

  bindTabEvents();
  bindTranslateActions();

  if (dom.videoFrame) {
    dom.videoFrame.addEventListener('load', () => {
      resetVideoLoadingWatch();
      setVideoStatus('已载入视频，如未自动播放请点击播放器中的播放键。');
    });
  }
  setActiveModule(MODULE_CARDS);
}

init().catch((error) => {
  console.error(error);
  window.alert('页面加载失败，请刷新后重试。');
});
