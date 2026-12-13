/* =========================================================
   PHOTO FUN STUDIO — 앱 컨트롤러
   ========================================================= */

import {
  pencilFilter,
  inkFilter,
  charcoalFilter,
  celFilter,
  retroFilter,
  colorPopFilter,
} from './filters.js';
import { drawPanel, drawMagazine, drawPolaroid } from './frames.js';

const $ = (sel) => document.querySelector(sel);

const PREVIEW_MAX = 1500;
const SAVE_MAX = 4096;

/* ---------- 스타일 정의 ---------- */
const STYLES = {
  pencil: {
    id: 'pencil', cat: 'sketch', emoji: '✏️', name: '연필 스케치', desc: '부드러운 연필 데생',
    caption: '연필 스케치 — 종이에 연필로 슥슥 그린 느낌',
    defaults: { strength: 100, line: 55, contrast: 78 },
    controls: [
      { key: 'strength', label: '강도', min: 0, max: 100 },
      { key: 'line', label: '선 굵기', min: 0, max: 100 },
      { key: 'contrast', label: '명암 대비', min: 0, max: 100 },
    ],
  },
  ink: {
    id: 'ink', cat: 'sketch', emoji: '🖋️', name: '펜화 · 잉크', desc: '고대비 해칭과 외곽선',
    caption: '펜화 · 만화 잉크 — 검은 선과 해칭으로 그린 그림',
    defaults: { strength: 100, line: 50, contrast: 55 },
    controls: [
      { key: 'strength', label: '강도', min: 0, max: 100 },
      { key: 'line', label: '선 굵기', min: 0, max: 100 },
      { key: 'contrast', label: '명암 대비', min: 0, max: 100 },
    ],
  },
  charcoal: {
    id: 'charcoal', cat: 'sketch', emoji: '🪵', name: '목탄 · 빈티지', desc: '거친 종이 질감',
    caption: '목탄 · 빈티지 스케치 — 크림색 종이 위 거친 목탄',
    defaults: { strength: 100, line: 60, contrast: 54 },
    controls: [
      { key: 'strength', label: '강도', min: 0, max: 100 },
      { key: 'line', label: '번짐', min: 0, max: 100 },
      { key: 'contrast', label: '명암 대비', min: 0, max: 100 },
    ],
  },
  cel: {
    id: 'cel', cat: 'anime', emoji: '🎨', name: '셀 셰이딩', desc: '애니메이션 채색 톤',
    caption: '셀 셰이딩 — 색을 banding해 애니메이션 한 장면처럼',
    defaults: { strength: 100, levels: 5, line: 45 },
    controls: [
      { key: 'strength', label: '강도', min: 0, max: 100 },
      { key: 'levels', label: '색 단계', min: 3, max: 8 },
      { key: 'line', label: '외곽선', min: 0, max: 100 },
    ],
  },
  retro: {
    id: 'retro', cat: 'anime', emoji: '📼', name: '90s 스포츠 애니', desc: '따뜻한 필름 그레인',
    caption: '90년대 스포츠 애니 — 따뜻한 필름빛과 굵은 선화',
    defaults: { strength: 100, levels: 5, line: 55 },
    controls: [
      { key: 'strength', label: '강도', min: 0, max: 100 },
      { key: 'levels', label: '색 단계', min: 3, max: 8 },
      { key: 'line', label: '선 굵기', min: 0, max: 100 },
    ],
  },
  panel: {
    id: 'panel', cat: 'fun', emoji: '💥', name: '만화 한 컷', desc: '집중선 + 말풍선',
    caption: '만화 한 컷 — 집중선과 말풍선을 넣은 흑백 컷',
    frame: 'panel',
    defaults: { strength: 100, contrast: 58 },
    controls: [
      { key: 'strength', label: '만화 톤 강도', min: 0, max: 100 },
      { key: 'contrast', label: '대비', min: 0, max: 100 },
    ],
    texts: [{ key: 'bubble', label: '말풍선 문구', placeholder: '한 방에 끝내버려!', max: 30 }],
    textDefaults: { bubble: '끝내주는 한 컷!' },
  },
  magazine: {
    id: 'magazine', cat: 'fun', emoji: '📰', name: '매거진 표지', desc: '헤드라인 프레임',
    caption: '매거진 표지 — 헤드라인과 바코드를 넣은 커버',
    frame: 'magazine',
    defaults: { strength: 100 },
    controls: [{ key: 'strength', label: '표지 색감 강도', min: 0, max: 100 }],
    texts: [
      { key: 'title', label: '표지 제목', placeholder: 'PHOTO FUN', max: 16 },
      { key: 'sub', label: '부제', placeholder: '올겨울 가장 빛나는 순간', max: 40 },
    ],
    textDefaults: { title: 'PHOTO FUN', sub: '올겨울 가장 빛나는 순간' },
  },
  polaroid: {
    id: 'polaroid', cat: 'fun', emoji: '🖼️', name: '폴라로이드', desc: '캡션 · 날짜 프레임',
    caption: '폴라로이드 — 사진 아래 손글씨 캡션과 날짜',
    frame: 'polaroid',
    defaults: { strength: 100 },
    controls: [{ key: 'strength', label: '빈티지 톤 강도', min: 0, max: 100 }],
    texts: [
      { key: 'caption', label: '캡션', placeholder: '우리의 겨울, 2026', max: 30 },
      { key: 'date', label: '날짜', placeholder: '2026.12.14', max: 14 },
    ],
    textDefaults: { caption: '우리의 겨울, 2026' },
  },
  colorpop: {
    id: 'colorpop', cat: 'fun', emoji: '🌈', name: '컬러 팝', desc: '한 색만 남기기',
    caption: '컬러 팝 — 고른 색만 살아나고 나머지는 흑백',
    defaults: { strength: 100, hue: 12, range: 34 },
    controls: [
      { key: 'strength', label: '강도', min: 0, max: 100 },
      { key: 'hue', label: '강조 색상', min: 0, max: 360, format: (v) => `${Math.round(v)}°` },
      { key: 'range', label: '색 범위', min: 10, max: 80 },
    ],
  },
};

/* ---------- 상태 ---------- */
const state = {
  image: null,
  width: 0,
  height: 0,
  fileName: '',
  previewSrc: null,
  styleId: 'pencil',
  cat: 'sketch',
  params: {},
  texts: {},
  split: 0.5,
  compare: true,
  rendering: false,
};

/* ---------- 초기화 ---------- */
function init() {
  for (const st of Object.values(STYLES)) {
    state.params[st.id] = { ...st.defaults };
    const td = { ...(st.textDefaults || {}) };
    if (st.id === 'polaroid') {
      const d = new Date();
      td.date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    }
    state.texts[st.id] = td;
  }
  buildStyleGrid();
  buildControls();
  buildTexts();
  bindEvents();
  updateCompareUI();
}

/* ---------- UI 빌드 ---------- */
function buildStyleGrid() {
  const grid = $('#styleGrid');
  grid.innerHTML = '';
  const list = Object.values(STYLES).filter((s) => s.cat === state.cat);
  for (const st of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'style-card' + (st.id === state.styleId ? ' is-active' : '');
    b.dataset.id = st.id;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(st.id === state.styleId));
    b.innerHTML =
      `<span class="sc-emoji" aria-hidden="true">${st.emoji}</span>` +
      `<span class="sc-name">${st.name}</span>` +
      `<span class="sc-desc">${st.desc}</span>` +
      `<span class="sc-check" aria-hidden="true">✓</span>`;
    b.addEventListener('click', () => selectStyle(st.id));
    grid.appendChild(b);
  }
  $('#styleCount').textContent = `${Object.keys(STYLES).length}가지 스타일`;
}

function buildControls() {
  const st = STYLES[state.styleId];
  const p = state.params[st.id];
  const wrap = $('#controls');
  wrap.innerHTML = '';
  for (const c of st.controls || []) {
    const row = document.createElement('label');
    row.className = 'ctrl';
    const fmt = c.format || ((v) => String(Math.round(v)));
    row.innerHTML = `<span class="ctrl-head"><span>${c.label}</span><output>${fmt(p[c.key])}</output></span>`;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = c.min;
    input.max = c.max;
    input.step = c.step || 1;
    input.value = p[c.key];
    if (c.key === 'hue') input.className = 'hue';
    const out = row.querySelector('output');
    const paint = () => {
      const pct = ((input.value - c.min) / (c.max - c.min)) * 100;
      input.style.setProperty('--fill', `${pct}%`);
      out.textContent = fmt(Number(input.value));
    };
    paint();
    input.addEventListener('input', () => {
      p[c.key] = Number(input.value);
      paint();
      scheduleRender();
    });
    row.appendChild(input);
    wrap.appendChild(row);
  }
}

function buildTexts() {
  const st = STYLES[state.styleId];
  const wrap = $('#texts');
  wrap.innerHTML = '';
  if (!st.texts) return;
  for (const t of st.texts) {
    const label = document.createElement('label');
    label.className = 'txt';
    label.innerHTML = `<span class="txt-label">${t.label}</span>`;
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = t.max || 40;
    input.placeholder = t.placeholder || '';
    input.value = state.texts[st.id][t.key] ?? '';
    input.addEventListener('input', () => {
      state.texts[st.id][t.key] = input.value;
      scheduleRender();
    });
    label.appendChild(input);
    wrap.appendChild(label);
  }
}

function selectStyle(id) {
  const st = STYLES[id];
  if (!st) return;
  state.styleId = id;
  if (st.cat !== state.cat) {
    state.cat = st.cat;
    setTab(st.cat);
  }
  document.querySelectorAll('.style-card').forEach((el) => {
    const on = el.dataset.id === id;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-checked', String(on));
  });
  buildControls();
  buildTexts();
  $('#styleCaption').textContent = st.caption;
  scheduleRender(true);
}

function setTab(cat) {
  document.querySelectorAll('.tab').forEach((t) => {
    const on = t.dataset.cat === cat;
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', String(on));
  });
  buildStyleGrid();
}

/* ---------- 이벤트 ---------- */
function bindEvents() {
  const fileInput = $('#fileInput');
  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files[0]) loadFile(fileInput.files[0]);
    fileInput.value = '';
  });

  const dz = $('#dropzone');
  ['dragenter', 'dragover'].forEach((ev) =>
    dz.addEventListener(ev, (e) => {
      e.preventDefault();
      dz.classList.add('is-drag');
    })
  );
  ['dragleave', 'dragend'].forEach((ev) =>
    dz.addEventListener(ev, () => dz.classList.remove('is-drag'))
  );
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('is-drag');
    const f = e.dataTransfer?.files?.[0];
    if (f) loadFile(f);
  });

  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    if (e.dataTransfer?.files?.length) {
      e.preventDefault();
      loadFile(e.dataTransfer.files[0]);
    }
  });
  window.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) {
          e.preventDefault();
          loadFile(f);
          return;
        }
      }
    }
  });

  document.querySelectorAll('.sample').forEach((b) =>
    b.addEventListener('click', () => loadSample(b.dataset.sample))
  );
  document.querySelectorAll('.tab').forEach((t) =>
    t.addEventListener('click', () => {
      state.cat = t.dataset.cat;
      setTab(state.cat);
      const first = Object.values(STYLES).find((s) => s.cat === state.cat);
      if (first) selectStyle(first.id);
    })
  );

  $('#saveBtn').addEventListener('click', savePNG);
  $('#saveBtnTop').addEventListener('click', savePNG);
  $('#resetBtn').addEventListener('click', resetParams);

  $('#compareBtn').addEventListener('click', () => {
    state.compare = !state.compare;
    updateCompareUI();
    toast(state.compare ? '분할 비교 켜짐 — 가운데 선을 끌어 보세요' : '변환 결과만 보기');
  });

  const hold = $('#holdBtn');
  const showOriginal = (on) => {
    $('#canvasStack').classList.toggle('show-original', on);
    hold.classList.toggle('is-on', on);
  };
  hold.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!state.image) return;
    showOriginal(true);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
    hold.addEventListener(ev, () => showOriginal(false))
  );
  hold.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') showOriginal(true);
  });
  hold.addEventListener('keyup', () => showOriginal(false));

  // 분할 비교 드래그
  const stack = $('#canvasStack');
  let dragging = false;
  const setSplit = (clientX) => {
    const r = stack.getBoundingClientRect();
    if (!r.width) return;
    state.split = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    applySplit();
  };
  stack.addEventListener('pointerdown', (e) => {
    if (!state.compare || !state.image) return;
    dragging = true;
    stack.setPointerCapture?.(e.pointerId);
    setSplit(e.clientX);
  });
  stack.addEventListener('pointermove', (e) => {
    if (dragging) setSplit(e.clientX);
  });
  ['pointerup', 'pointercancel'].forEach((ev) =>
    stack.addEventListener(ev, () => (dragging = false))
  );
  const divider = $('#divider');
  divider.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      state.split = Math.min(1, Math.max(0, state.split + (e.key === 'ArrowRight' ? 0.04 : -0.04)));
      applySplit();
    }
  });

  window.addEventListener('resize', debounce(layoutStage, 120));
}

function updateCompareUI() {
  const btn = $('#compareBtn');
  btn.classList.toggle('is-on', state.compare);
  btn.setAttribute('aria-pressed', String(state.compare));
  $('#canvasStack').classList.toggle('no-compare', !state.compare);
  applySplit();
}

function applySplit() {
  const pct = state.split * 100;
  const stack = $('#canvasStack');
  stack.style.setProperty('--split', `${pct}%`);
  $('#divider').style.left = `${pct}%`;
  $('#divider').setAttribute('aria-valuenow', String(Math.round(pct)));
}

function resetParams() {
  const st = STYLES[state.styleId];
  state.params[st.id] = { ...st.defaults };
  const td = { ...(st.textDefaults || {}) };
  if (st.id === 'polaroid') {
    const d = new Date();
    td.date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }
  state.texts[st.id] = td;
  buildControls();
  buildTexts();
  scheduleRender(true);
  toast('이 스타일 설정을 초기화했어요');
}

/* ---------- 이미지 불러오기 ---------- */
function loadImgEl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

async function decodeSource(file) {
  if (typeof file === 'string') return loadImgEl(file);
  if (window.createImageBitmap) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (err) {
      /* fall through */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImgEl(url);
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  }
}

async function loadFile(file) {
  if (!file) return;
  if (file.type && !file.type.startsWith('image/')) {
    toast('이미지 파일만 올릴 수 있어요 (JPG · PNG · WEBP)');
    return;
  }
  try {
    const src = await decodeSource(file);
    setImage(src, file.name || '사진');
  } catch (err) {
    console.error(err);
    toast('이미지를 읽지 못했어요. 다른 사진으로 시도해 주세요.');
  }
}

async function loadSample(path) {
  try {
    toast('샘플 사진을 불러오는 중…');
    const img = await loadImgEl(path);
    setImage(img, path.split('/').pop(), '샘플 사진');
  } catch (err) {
    console.error(err);
    toast('샘플 사진을 불러오지 못했어요.');
  }
}

function setImage(src, name, kind) {
  const w = src.width || src.naturalWidth;
  const h = src.height || src.naturalHeight;
  if (!w || !h) {
    toast('이미지 크기를 읽지 못했어요.');
    return;
  }
  state.image = src;
  state.width = w;
  state.height = h;
  state.fileName = name || '사진';

  const preview = sourceCanvasFor(PREVIEW_MAX, src, w, h);
  state.previewSrc = preview;

  const co = $('#canvasOriginal');
  const cr = $('#canvasResult');
  co.width = preview.width;
  co.height = preview.height;
  cr.width = preview.width;
  cr.height = preview.height;
  const octx = co.getContext('2d');
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(preview, 0, 0);

  $('#emptyState').hidden = true;
  $('#canvasStack').hidden = false;
  $('#editor').hidden = false;

  $('#fileName').textContent = state.fileName;
  $('#fileMeta').textContent = `원본 ${w}×${h}px${kind ? ' · ' + kind : ''}`;

  const save = sourceCanvasFor(SAVE_MAX, src, w, h);
  $('#outDims').textContent = `저장 크기 ${save.width}×${save.height}px`;

  layoutStage();
  state.split = 0.5;
  applySplit();
  scheduleRender(true);
  if (window.matchMedia('(max-width: 980px)').matches) {
    setTimeout(() => $('#stage').scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  }
}

function sourceCanvasFor(max, src = state.image, w = state.width, h = state.height) {
  const scale = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/* ---------- 렌더링 ---------- */
function renderTo(canvas, srcCanvas, st, params, texts) {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const s = Math.max(W, H) / 1000;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, W, H);

  if (st.frame === 'panel') {
    drawPanel(ctx, W, H, srcCanvas, params, texts);
    return;
  }
  if (st.frame === 'magazine') {
    drawMagazine(ctx, W, H, srcCanvas, params, texts);
    return;
  }
  if (st.frame === 'polaroid') {
    drawPolaroid(ctx, W, H, srcCanvas, params, texts);
    return;
  }

  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H);
  let out;
  switch (st.id) {
    case 'pencil': out = pencilFilter(img, params, s); break;
    case 'ink': out = inkFilter(img, params, s); break;
    case 'charcoal': out = charcoalFilter(img, params, s); break;
    case 'cel': out = celFilter(img, params, s); break;
    case 'retro': out = retroFilter(img, params, s); break;
    case 'colorpop': out = colorPopFilter(img, params, s); break;
    default: out = img;
  }
  ctx.putImageData(out, 0, 0);
}

let renderToken = 0;
let renderTimer = null;

function scheduleRender(immediate = false) {
  if (!state.previewSrc) return;
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => renderPreview(), immediate ? 0 : 45);
}

async function renderPreview() {
  if (!state.previewSrc || !state.image) return;
  const token = ++renderToken;
  state.rendering = true;
  const busy = $('#busy');
  const t0 = performance.now();
  const busyTimer = setTimeout(() => {
    if (token === renderToken) busy.hidden = false;
  }, 160);
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  if (token !== renderToken) return;

  try {
    renderTo(
      $('#canvasResult'),
      state.previewSrc,
      STYLES[state.styleId],
      state.params[state.styleId],
      state.texts[state.styleId]
    );
  } catch (err) {
    console.error(err);
    toast('변환 중 문제가 생겼어요. 다른 스타일을 눌러 보세요.');
  } finally {
    clearTimeout(busyTimer);
    if (token === renderToken) {
      busy.hidden = true;
      state.rendering = false;
      if (performance.now() - t0 > 900) {
        /* 아주 느린 기기에서는 살짝 알려만 준다 */
      }
    }
  }
}

/* ---------- 저장 ---------- */
function pad2(n) {
  return String(n).padStart(2, '0');
}

async function savePNG() {
  if (!state.image) {
    toast('먼저 사진을 올려 주세요');
    return;
  }
  const style = STYLES[state.styleId];
  const btn = $('#saveBtn');
  const topBtn = $('#saveBtnTop');
  btn.disabled = true;
  topBtn.disabled = true;

  const busy = $('#busy');
  busy.hidden = false;
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));

  try {
    const src = sourceCanvasFor(SAVE_MAX);
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    renderTo(out, src, style, state.params[state.styleId], state.texts[state.styleId]);

    const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('png encode failed');

    const d = new Date();
    const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
    const name = `photo-fun-studio_${style.id}_${stamp}.png`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);

    toast(`PNG 저장 완료 · ${out.width}×${out.height}px`);
  } catch (err) {
    console.error(err);
    toast('저장에 실패했어요. 잠시 뒤 다시 시도해 주세요.');
  } finally {
    busy.hidden = true;
    btn.disabled = false;
    topBtn.disabled = false;
  }
}

/* ---------- 레이아웃 / 유틸 ---------- */
function layoutStage() {
  if (!state.previewSrc) return;
  const frame = $('#canvasFrame');
  const cs = getComputedStyle(frame);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const availW = frame.clientWidth - padX - 2;
  const availH = Math.max(240, window.innerHeight * 0.68) - padY;
  const ar = state.width / state.height;
  let w = availW;
  if (w / ar > availH) w = availH * ar;
  const stack = $('#canvasStack');
  stack.style.width = `${Math.round(w)}px`;
  stack.style.height = `${Math.round(w / ar)}px`;
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('is-show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-show');
    setTimeout(() => (el.hidden = true), 220);
  }, 2400);
}

init();
