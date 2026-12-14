/* =========================================================
   PHOTO FUN STUDIO v2 — 앱 컨트롤러
   100% 브라우저 처리 · 외부 AI API 호출 없음
   ========================================================= */

import {
  pencilFilter, inkFilter, charcoalFilter, celFilter, retroFilter, colorPopFilter,
} from './filters.js';
import { drawPanel, drawMagazine, drawPolaroid } from './frames.js';
import { ADJUST_SPEC, ADJUST_PRESETS, defaultAdjust, applyAdjustments } from './adjust.js';
import { applyStroke, applyStrokes, remapStrokes } from './brush.js';
import { drawOverlays, remapOverlays, FONTS, TEXT_COLORS, STICKERS, newId } from './overlay.js';
import { prepareModel, buildMask, composeAI, drawBackground, getModelState, BG_PRESETS, BLEND_MODES } from './ai.js';
import { COLLAGE_LAYOUTS, COLLAGE_FRAMES, drawCollage, collageAspect, collageMetrics } from './collage.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
const PREVIEW_MAX = 1500;
const SAVE_MAX = 4096;
const GATE_CODE = '2014';
const GATE_KEY = 'pfs.gate.v2';
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/* ---------- 스타일 정의 ---------- */
const STYLES = {
  none: {
    id: 'none', cat: 'basic', emoji: '🖼️', name: '원본', desc: '필터 없이 그대로',
    caption: '원본 그대로 — 보정 · 누끼 · 프레임만 사용', defaults: {}, controls: [],
  },
  pencil: {
    id: 'pencil', cat: 'sketch', emoji: '✏️', name: '연필 스케치', desc: '부드러운 연필 데생',
    caption: '연필 스케치 — 종이에 연필로 슥슥 그린 느낌',
    defaults: { strength: 100, line: 48, contrast: 92 },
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
      { key: 'date', label: '날짜', placeholder: '2026.12.15', max: 14 },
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

const FILTERS = {
  pencil: pencilFilter,
  ink: inkFilter,
  charcoal: charcoalFilter,
  cel: celFilter,
  retro: retroFilter,
  colorpop: colorPopFilter,
};
const FRAMES = { panel: drawPanel, magazine: drawMagazine, polaroid: drawPolaroid };
const TABS = [
  { id: 'basic', label: '기본' },
  { id: 'sketch', label: '흑백 스케치' },
  { id: 'anime', label: '애니 톤' },
  { id: 'fun', label: '합성·프레임' },
];

/* ---------- 상태 ---------- */
function freshParams() {
  const out = {};
  for (const st of Object.values(STYLES)) out[st.id] = { ...(st.defaults || {}) };
  return out;
}
function freshTexts() {
  const out = {};
  for (const st of Object.values(STYLES)) {
    const td = { ...(st.textDefaults || {}) };
    if (st.id === 'polaroid' && !td.date) td.date = todayStr();
    out[st.id] = td;
  }
  return out;
}

const state = {
  src: null,
  srcW: 0,
  srcH: 0,
  name: '',
  mode: 'single', // single | collage
  transform: { rot: 0, flipH: false, flipV: false },
  crop: { x: 0, y: 0, w: 1, h: 1 },
  cropping: false,
  cropUI: { x: 0, y: 0, w: 1, h: 1 },
  cropRatio: null,
  styleId: 'pencil',
  cat: 'sketch',
  params: freshParams(),
  texts: freshTexts(),
  adjust: defaultAdjust(),
  brush: { strokes: [], mode: 'mosaic', size: 7, strength: 60 },
  overlays: [],
  selected: null,
  ai: {
    mode: 'none', bgId: 'studio-white', bgImage: null, blur: 14,
    exposure: null, blend: 'screen', opacity: 0.6, mask: null, maskKey: '', maskSource: '',
  },
  collage: {
    count: 4, layout: 'strip4', frame: 'life4cut', photos: [], gap: 3,
    caption: 'PHOTO FUN', date: todayStr(),
  },
  compare: true,
  split: 0.5,
  tool: 'style',
  history: [],
  hIndex: -1,
  thumbURL: {},
  boxes: [],
  canvasW: 0,
  canvasH: 0,
};

/* ---------- 토스트 ---------- */
let toastTimer = null;
function toast(msg, ms = 2300) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('is-show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-show');
    setTimeout(() => { el.hidden = true; }, 220);
  }, ms);
}

/* ---------- 게이트 ---------- */
function initGate() {
  const gate = $('#gate');
  const card = gate.querySelector('.gate-card');
  const msgEl = $('#gateMsg');
  const dots = () => $$('#pin i');
  let buf = '';

  const paint = () => dots().forEach((el, i) => el.classList.toggle('on', i < buf.length));
  const say = (t) => { msgEl.textContent = t || ''; };

  const press = (k) => {
    if (k === 'del') { buf = buf.slice(0, -1); say(''); paint(); return; }
    if (k === 'ok') { submit(); return; }
    if (!/^\d$/.test(k)) return;
    if (buf.length >= 4) return;
    buf += k;
    say('');
    paint();
    if (buf.length === 4) setTimeout(submit, 120);
  };

  const submit = () => {
    if (buf.length < 4) { say('4자리를 모두 입력해 주세요'); return; }
    if (buf === GATE_CODE) {
      try { localStorage.setItem(GATE_KEY, 'ok'); } catch (e) { /* 저장 불가 환경 */ }
      unlock();
      return;
    }
    say('코드가 달라요. 다시 입력해 주세요.');
    buf = '';
    paint();
    card.classList.add('is-shake');
    setTimeout(() => card.classList.remove('is-shake'), 420);
  };

  $('#keypad').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) press(b.dataset.k);
  });
  window.addEventListener('keydown', (e) => {
    if (gate.hidden || gate.classList.contains('is-out')) return;
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('del');
    else if (e.key === 'Enter') press('ok');
  });

  let unlocked = false;
  try {
    unlocked = localStorage.getItem(GATE_KEY) === 'ok' || sessionStorage.getItem(GATE_KEY) === 'ok';
  } catch (e) { unlocked = false; }
  if (unlocked) {
    gate.hidden = true;
    $('#appShell').hidden = false;
  }
}

function unlock() {
  const gate = $('#gate');
  gate.classList.add('is-out');
  $('#appShell').hidden = false;
  setTimeout(() => { gate.hidden = true; }, 380);
  requestAnimationFrame(() => {
    layoutStage();
    toast('어서 오세요! 사진을 올리면 바로 시작돼요');
  });
}

/* ---------- 스타일 UI ---------- */
function buildStyleTabs() {
  const wrap = $('#styleTabs');
  wrap.innerHTML = '';
  for (const t of TABS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab' + (state.cat === t.id ? ' is-active' : '');
    b.dataset.cat = t.id;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(state.cat === t.id));
    b.textContent = t.label;
    b.addEventListener('click', () => {
      state.cat = t.id;
      buildStyleTabs();
      buildStyleGrid();
    });
    wrap.appendChild(b);
  }
}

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
    const thumb = state.thumbURL[st.id]
      ? `<img class="sc-thumb" src="${state.thumbURL[st.id]}" alt="">`
      : `<span class="sc-thumb">${st.emoji}</span>`;
    b.innerHTML = `${thumb}<span class="sc-meta"><span class="sc-name">${st.name}</span><span class="sc-desc">${st.desc}</span></span><span class="sc-check">✓</span>`;
    b.addEventListener('click', () => selectStyle(st.id));
    grid.appendChild(b);
  }
  $('#styleCount').textContent = `${Object.keys(STYLES).length}가지`;
}

function updateStyleSelection() {
  $$('.style-card').forEach((el) => {
    const on = el.dataset.id === state.styleId;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-checked', String(on));
  });
  $$('.thumb').forEach((el) => el.classList.toggle('is-on', el.dataset.id === state.styleId));
}

function selectStyle(id) {
  if (!STYLES[id]) return;
  state.styleId = id;
  const st = STYLES[id];
  if (st.cat !== state.cat) {
    state.cat = st.cat;
    buildStyleTabs();
    buildStyleGrid();
  }
  updateStyleSelection();
  buildControls();
  buildTexts();
  pushHistory();
  scheduleRender(0);
}

function buildControls() {
  const st = STYLES[state.styleId];
  const p = state.params[st.id] || {};
  const wrap = $('#controls');
  wrap.innerHTML = '';
  for (const c of st.controls || []) {
    const row = document.createElement('label');
    row.className = 'ctrl';
    const fmt = c.format || ((v) => String(Math.round(v)));
    row.innerHTML = `<span class="ctrl-head"><span>${c.label}</span><output></output></span>`;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = c.min;
    input.max = c.max;
    input.step = c.step || 1;
    input.value = p[c.key] ?? c.min;
    if (c.key === 'hue') input.className = 'hue';
    const out = row.querySelector('output');
    out.textContent = fmt(Number(input.value));
    const paint = () => {
      const p2 = ((input.value - c.min) / (c.max - c.min)) * 100;
      input.style.setProperty('--fill', `${p2}%`);
      out.textContent = fmt(Number(input.value));
    };
    paint();
    input.addEventListener('input', () => {
      p[c.key] = Number(input.value);
      paint();
      scheduleRender(30);
    });
    input.addEventListener('change', pushHistory);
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
    input.value = state.texts[st.id]?.[t.key] ?? '';
    input.addEventListener('input', () => {
      state.texts[st.id][t.key] = input.value;
      scheduleRender(60);
    });
    input.addEventListener('change', pushHistory);
    label.appendChild(input);
    wrap.appendChild(label);
  }
}

/* ---------- 썸네일 스트립 ---------- */
function thumbSource() {
  const size = 520;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const s = state.src;
  const sw = state.srcW;
  const sh = state.srcH;
  const scale = Math.max(size / sw, size / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s, (size - dw) / 2, (size - dh) / 2, dw, dh);
  return c;
}

async function buildThumbs() {
  const strip = $('#strip');
  strip.innerHTML = '';
  if (!state.src) return;
  const srcCanvas = thumbSource();
  for (const st of Object.values(STYLES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thumb' + (st.id === state.styleId ? ' is-on' : '');
    btn.dataset.id = st.id;
    btn.title = `${st.name} — ${st.desc}`;
    let out;
    try {
      out = styleCanvas(srcCanvas, st.id, state.params[st.id], state.texts[st.id], true);
    } catch (e) {
      out = srcCanvas;
    }
    const c = makeCanvas(180, 180);
    const cctx = c.getContext('2d');
    cctx.imageSmoothingQuality = 'high';
    cctx.drawImage(out, 0, 0, 180, 180);
    c.className = '';
    btn.appendChild(c);
    const label = document.createElement('span');
    label.textContent = st.name;
    btn.appendChild(label);
    btn.addEventListener('click', () => selectStyle(st.id));
    strip.appendChild(btn);
    try { state.thumbURL[st.id] = c.toDataURL('image/jpeg', 0.72); } catch (e) { /* ignore */ }
    await raf();
  }
  if (state.cat) buildStyleGrid();
}

/* ---------- 변환·자르기 ---------- */
function baseDims() {
  const rot90 = state.transform.rot % 180 !== 0;
  return rot90 ? { tw: state.srcH, th: state.srcW } : { tw: state.srcW, th: state.srcH };
}
function effectiveCrop() {
  return state.cropping ? { x: 0, y: 0, w: 1, h: 1 } : state.crop;
}

function buildBase(maxPx, cropOverride) {
  const src = state.src;
  if (!src) return makeCanvas(2, 2);
  const { tw, th } = baseDims();
  const scale = Math.min(1, maxPx / Math.max(tw, th));
  const cw = Math.max(1, Math.round(tw * scale));
  const ch = Math.max(1, Math.round(th * scale));
  const rot = state.transform.rot;

  const tmp = makeCanvas(cw, ch);
  const tctx = tmp.getContext('2d');
  tctx.imageSmoothingQuality = 'high';
  if (rot === 90) {
    tctx.translate(cw, 0);
    tctx.rotate(Math.PI / 2);
    tctx.drawImage(src, 0, 0, ch, cw);
  } else if (rot === 180) {
    tctx.translate(cw, ch);
    tctx.rotate(Math.PI);
    tctx.drawImage(src, 0, 0, cw, ch);
  } else if (rot === 270) {
    tctx.translate(0, ch);
    tctx.rotate(-Math.PI / 2);
    tctx.drawImage(src, 0, 0, ch, cw);
  } else {
    tctx.drawImage(src, 0, 0, cw, ch);
  }

  let oriented = tmp;
  if (state.transform.flipH || state.transform.flipV) {
    oriented = makeCanvas(cw, ch);
    const octx = oriented.getContext('2d');
    octx.imageSmoothingQuality = 'high';
    octx.translate(state.transform.flipH ? cw : 0, state.transform.flipV ? ch : 0);
    octx.scale(state.transform.flipH ? -1 : 1, state.transform.flipV ? -1 : 1);
    octx.drawImage(tmp, 0, 0);
  }

  const cr = cropOverride || effectiveCrop();
  if (cr.x <= 0.0001 && cr.y <= 0.0001 && cr.w >= 0.9999 && cr.h >= 0.9999) return oriented;

  const ox = Math.round(cr.x * cw);
  const oy = Math.round(cr.y * ch);
  const ow = Math.max(1, Math.round(cr.w * cw));
  const oh = Math.max(1, Math.round(cr.h * ch));
  const out = makeCanvas(ow, oh);
  const octx2 = out.getContext('2d');
  octx2.imageSmoothingQuality = 'high';
  octx2.drawImage(oriented, ox, oy, ow, oh, 0, 0, ow, oh);
  return out;
}

function styleCanvas(base, styleId, params, texts, forThumb = false) {
  const st = STYLES[styleId];
  if (!st || styleId === 'none' || (!st.frame && !FILTERS[styleId])) return base;
  const W = base.width;
  const H = base.height;
  const s = Math.max(W, H) / 1000;
  const out = makeCanvas(W, H);
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (st.frame) {
    ctx.imageSmoothingQuality = 'high';
    FRAMES[st.frame](ctx, W, H, base, params || {}, texts || {});
    return out;
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(base, 0, 0);
  if (forThumb) {
    // 아주 작은 썸네일에서는 필터가 뭉개지지 않도록 원본 대비를 살짝 올린다
    ctx.globalCompositeOperation = 'source-over';
  }
  const img = ctx.getImageData(0, 0, W, H);
  let res;
  try {
    res = FILTERS[styleId](img, params || {}, s);
  } catch (e) {
    console.warn('filter failed', styleId, e);
    return base;
  }
  if (res && res !== img) ctx.putImageData(res, 0, 0);
  return out;
}

/* ---------- AI 마스크 ---------- */
function needsMask() {
  return state.mode === 'single' && (state.ai.mode === 'cutout' || state.ai.mode === 'replace' || state.ai.mode === 'blur');
}
function maskKey() {
  const { rot, flipH, flipV } = state.transform;
  const c = state.crop;
  return `${state.name}|${state.srcW}x${state.srcH}|${rot}|${flipH}|${flipV}|${c.x.toFixed(4)},${c.y.toFixed(4)},${c.w.toFixed(4)},${c.h.toFixed(4)}`;
}
async function ensureMask(force = false) {
  if (!needsMask()) return null;
  const key = maskKey();
  if (!force && state.ai.mask && state.ai.maskKey === key) return state.ai.mask;
  const base = buildBase(640);
  const res = await buildMask(base);
  state.ai.mask = res.canvas;
  state.ai.maskKey = key;
  state.ai.maskSource = res.source;
  state.ai.maskMeta = res.meta || null;
  updateAIBadge();
  return res.canvas;
}
function invalidateMask() {
  state.ai.mask = null;
  state.ai.maskKey = '';
}

/* ---------- 렌더 ---------- */
function renderScene(maxPx, flags = {}) {
  const { style = true, adjust = true, ai = true, extras = true } = flags;
  const styleId = style ? state.styleId : 'none';
  const applyStyle = (c) => styleCanvas(c, styleId, state.params[styleId], state.texts[styleId]);
  let out;
  let boxes = [];

  if (state.mode === 'collage') {
    out = drawCollage({
      photos: collagePhotos(),
      layout: state.collage.layout,
      frame: state.collage.frame,
      gap: state.collage.gap,
      caption: state.collage.caption,
      date: state.collage.date,
      maxPx,
      applyStyle: style && styleId !== 'none' && !STYLES[styleId].frame ? applyStyle : null,
      styleId,
    });
    if (adjust) applyAdjustments(out, state.adjust);
  } else {
    const base = buildBase(maxPx);
    let c = applyStyle(base);
    if (adjust) applyAdjustments(c, state.adjust);
    if (ai && state.ai.mode !== 'none') {
      if (state.ai.mode === 'exposure') {
        c = composeAI(c, state.ai, null, state.ai.exposure);
      } else if (state.ai.mask) {
        c = composeAI(c, state.ai, state.ai.mask, null);
      }
    }
    out = c;
  }

  if (extras) {
    applyStrokes(out, state.brush.strokes);
    boxes = drawOverlays(out.getContext('2d', { willReadFrequently: false }), out.width, out.height, state.overlays);
  }
  return { canvas: out, boxes };
}

function collagePhotos() {
  const list = state.collage.photos.filter(Boolean);
  if (list.length) return list;
  return state.src ? [state.src] : [];
}

let renderTimer = null;
let renderJob = 0;
let busyTimer = null;

function scheduleRender(delay = 40) {
  if (!state.src) return;
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => doRender(), delay);
}

async function doRender() {
  if (!state.src) return;
  const job = ++renderJob;
  const busy = $('#busy');
  clearTimeout(busyTimer);
  busyTimer = setTimeout(() => {
    if (job === renderJob) { $('#busyText').textContent = '처리 중…'; busy.hidden = false; }
  }, 220);

  try {
    if (needsMask() && !state.ai.mask) {
      if (job !== renderJob) return;
      $('#busyText').textContent = '인물을 찾는 중…';
      await ensureMask();
      if (job !== renderJob) return;
    }
    await raf();
    if (job !== renderJob) return;

    const main = renderScene(PREVIEW_MAX, {});
    if (job !== renderJob) return;
    const orig = renderScene(PREVIEW_MAX, { style: false, adjust: false, ai: false, extras: false });

    paint(main, orig);
    state.boxes = main.boxes || [];
    state.canvasW = main.canvas.width;
    state.canvasH = main.canvas.height;
    layoutStage();
    positionSelBox();
    updateOutDims();
  } catch (e) {
    console.error('render failed', e);
    toast('처리 중 문제가 생겼어요. 다른 도구로 시도해 보세요.');
  } finally {
    clearTimeout(busyTimer);
    if (job === renderJob) busy.hidden = true;
  }
}

function paint(main, orig) {
  const cr = $('#canvasResult');
  const co = $('#canvasOriginal');
  for (const [cv, src] of [[cr, main.canvas], [co, orig.canvas]]) {
    if (cv.width !== src.width || cv.height !== src.height) {
      cv.width = src.width;
      cv.height = src.height;
    }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(src, 0, 0);
  }
  // 누끼 모드에서는 결과가 투명하므로 밑의 원본이 비치지 않게 가린다
  const alpha = state.mode === 'single' && state.ai.mode === 'cutout';
  $('#holder').classList.toggle('alpha-mode', alpha);
}

function updateOutDims() {
  const el = $('#outDims');
  if (!state.src) { el.textContent = ''; return; }
  const maxW = SAVE_MAX;
  let w;
  let h;
  if (state.mode === 'collage') {
    const m = collageMetrics({ layout: state.collage.layout, frame: state.collage.frame, gap: state.collage.gap });
    const scale = maxW / Math.max(m.W, m.H);
    w = Math.round(m.W * scale);
    h = Math.round(m.H * scale);
  } else {
    const { tw, th } = baseDims();
    const c = effectiveCrop();
    const pw = tw * c.w;
    const ph = th * c.h;
    const scale = Math.min(1, maxW / Math.max(pw, ph));
    w = Math.round(pw * scale);
    h = Math.round(ph * scale);
  }
  el.textContent = `저장 ${w}×${h}px`;
}

/* ---------- 스테이지 레이아웃 ---------- */
function currentAspect() {
  if (state.mode === 'collage') {
    return collageAspect({ layout: state.collage.layout, frame: state.collage.frame, gap: state.collage.gap });
  }
  if (!state.src) return 3 / 4;
  const { tw, th } = baseDims();
  const c = effectiveCrop();
  return (tw * c.w) / (th * c.h);
}

function updateSheet() {
  const mobile = window.matchMedia('(max-width: 900px)').matches;
  const panel = $('#panel');
  const open = panel && panel.classList.contains('is-open');
  const h = mobile && open ? Math.min(panel.getBoundingClientRect().height || 0, window.innerHeight * 0.45) : 0;
  document.documentElement.style.setProperty('--sheet', `${Math.round(h)}px`);
}

function layoutStage() {
  const holder = $('#holder');
  const stage = $('#stage');
  if (!holder || !stage) return;
  updateSheet();
  const ar = currentAspect();
  const availW = Math.max(120, stage.clientWidth - 36);
  const availH = Math.max(120, stage.clientHeight - 36);
  let w = availW;
  let h = w / ar;
  if (h > availH) { h = availH; w = h * ar; }
  holder.style.width = `${Math.round(w)}px`;
  holder.style.height = `${Math.round(h)}px`;
  positionCropRect();
  positionSelBox();
}

function applySplit() {
  const holder = $('#holder');
  const pct = state.split * 100;
  holder.style.setProperty('--split', `${pct}%`);
  const d = $('#divider');
  d.style.left = `${pct}%`;
  d.setAttribute('aria-valuenow', String(Math.round(pct)));
}

function updateCompareUI() {
  const btn = $('#compareBtn');
  btn.classList.toggle('is-on', state.compare);
  btn.setAttribute('aria-pressed', String(state.compare));
  $('#holder').classList.toggle('no-compare', !state.compare || state.cropping);
  applySplit();
}

/* ---------- 자르기 UI ---------- */
function startCropping() {
  if (!state.src) return;
  state.cropping = true;
  state.cropUI = { ...state.crop };
  $('#cropLayer').hidden = false;
  updateCompareUI();
  positionCropRect();
  updateCropInfo();
  scheduleRender(0);
}
function stopCropping(apply) {
  if (!state.cropping) return;
  state.cropping = false;
  $('#cropLayer').hidden = true;
  updateCompareUI();
  if (apply) commitCrop();
  else scheduleRender(0);
}
function commitCrop() {
  const c = state.cropUI;
  const unchanged = Math.abs(c.x - state.crop.x) < 0.002 && Math.abs(c.y - state.crop.y) < 0.002 &&
    Math.abs(c.w - state.crop.w) < 0.002 && Math.abs(c.h - state.crop.h) < 0.002;
  if (unchanged) { state.cropping = false; $('#cropLayer').hidden = true; updateCompareUI(); scheduleRender(0); return; }
  const old = state.crop;
  const map = (p) => ({ x: (p.x - c.x) / c.w, y: (p.y - c.y) / c.h });
  state.brush.strokes = remapStrokes(state.brush.strokes, map);
  state.overlays = remapOverlays(state.overlays, map);
  state.crop = { ...c };
  state.cropping = false;
  $('#cropLayer').hidden = true;
  invalidateMask();
  updateCompareUI();
  pushHistory();
  scheduleRender(0);
  void old;
  toast('자르기를 적용했어요');
}

function positionCropRect() {
  if (!state.cropping) return;
  const rect = $('#cropRect');
  const c = state.cropUI;
  rect.style.left = `${c.x * 100}%`;
  rect.style.top = `${c.y * 100}%`;
  rect.style.width = `${c.w * 100}%`;
  rect.style.height = `${c.h * 100}%`;
  updateCropInfo();
}
function updateCropInfo() {
  const el = $('#cropInfo');
  if (!el || !state.src) return;
  const { tw, th } = baseDims();
  const c = state.cropping ? state.cropUI : state.crop;
  el.textContent = `${Math.round(tw * c.w)}×${Math.round(th * c.h)}px`;
}

function setCropRatio(ratio) {
  state.cropRatio = ratio;
  $$('#ratioChips .chip').forEach((b) => b.classList.toggle('is-on', (b.dataset.ratio || '') === (ratio ? String(ratio) : '')));
  if (!ratio || !state.cropping) return;
  const { tw, th } = baseDims();
  const c = { ...state.cropUI };
  let pw = c.w * tw;
  let ph = c.h * th;
  if (pw / ph > ratio) pw = ph * ratio;
  else ph = pw / ratio;
  let w = pw / tw;
  let h = ph / th;
  if (w > 1) { w = 1; h = w * tw / ratio / th; }
  if (h > 1) { h = 1; w = h * th * ratio / tw; }
  const x = clamp(c.x + (c.w - w) / 2, 0, 1 - w);
  const y = clamp(c.y + (c.h - h) / 2, 0, 1 - h);
  state.cropUI = { x, y, w, h };
  positionCropRect();
}

function bindCropDrag() {
  const layer = $('#cropLayer');
  const rect = $('#cropRect');
  let drag = null;

  const norm = (e) => {
    const r = $('#holder').getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const onMove = (e) => {
    if (!drag) return;
    const p = norm(e);
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    const { tw, th } = baseDims();
    let c = { ...drag.orig };

    if (drag.kind === 'move') {
      c.x = clamp(drag.orig.x + dx, 0, 1 - c.w);
      c.y = clamp(drag.orig.y + dy, 0, 1 - c.h);
    } else {
      const h = drag.handle;
      let x0 = drag.orig.x, y0 = drag.orig.y, x1 = drag.orig.x + drag.orig.w, y1 = drag.orig.y + drag.orig.h;
      if (h.includes('w')) x0 = clamp(drag.orig.x + dx, 0, x1 - 0.06);
      if (h.includes('e')) x1 = clamp(drag.orig.x + drag.orig.w + dx, x0 + 0.06, 1);
      if (h.includes('n')) y0 = clamp(drag.orig.y + dy, 0, y1 - 0.06);
      if (h.includes('s')) y1 = clamp(drag.orig.y + drag.orig.h + dy, y0 + 0.06, 1);
      c = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };

      if (state.cropRatio) {
        const ratio = state.cropRatio;
        let pw = c.w * tw;
        let ph = c.h * th;
        if (pw / ph > ratio) pw = ph * ratio; else ph = pw / ratio;
        let w = pw / tw;
        let hh = ph / th;
        let nx = h.includes('w') ? x1 - w : c.x;
        let ny = h.includes('n') ? y1 - hh : c.y;
        if (w > 1) { w = 1; hh = (w * tw) / ratio / th; }
        if (hh > 1) { hh = 1; w = (hh * th * ratio) / tw; }
        nx = clamp(nx, 0, 1 - w);
        ny = clamp(ny, 0, 1 - hh);
        c = { x: nx, y: ny, w, h: hh };
      }
    }
    state.cropUI = c;
    positionCropRect();
  };

  const onUp = () => {
    drag = null;
    window.removeEventListener('pointermove', onMove);
  };

  const start = (e, kind, handle) => {
    e.preventDefault();
    e.stopPropagation();
    drag = { kind, handle, start: norm(e), orig: { ...state.cropUI } };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  };

  rect.addEventListener('pointerdown', (e) => {
    if (e.target.classList.contains('ch')) return;
    start(e, 'move');
  });
  $$('#cropRect .ch').forEach((h) => {
    h.addEventListener('pointerdown', (e) => start(e, 'resize', h.dataset.h));
  });
  layer.addEventListener('pointerdown', (e) => {
    if (e.target === layer) start(e, 'move');
  });
}

/* ---------- 회전·반전 ---------- */
function applyOrientation(kind) {
  if (!state.src) return;
  if (state.cropping) {
    commitCrop();
    state.cropping = true;
    state.cropUI = { ...state.crop };
    $('#cropLayer').hidden = false;
  }
  const cr = state.crop;
  const { rot, flipH, flipV } = state.transform;
  const toFull = (p) => ({ x: cr.x + p.x * cr.w, y: cr.y + p.y * cr.h });
  let fullMap;
  let newCr;

  if (kind === 'rotR' || kind === 'rotL') {
    const cw = kind === 'rotR';
    fullMap = cw ? (p) => ({ x: 1 - p.y, y: p.x }) : (p) => ({ x: p.y, y: 1 - p.x });
    newCr = cw
      ? { x: 1 - (cr.y + cr.h), y: cr.x, w: cr.h, h: cr.w }
      : { x: cr.y, y: 1 - (cr.x + cr.w), w: cr.h, h: cr.w };
  } else if (kind === 'flipH') {
    fullMap = (p) => ({ x: 1 - p.x, y: p.y });
    newCr = { ...cr, x: 1 - (cr.x + cr.w) };
  } else {
    fullMap = (p) => ({ x: p.x, y: 1 - p.y });
    newCr = { ...cr, y: 1 - (cr.y + cr.h) };
  }

  const fromFull = (p) => ({ x: (p.x - newCr.x) / newCr.w, y: (p.y - newCr.y) / newCr.h });
  const map = (p) => fromFull(fullMap(toFull(p)));

  state.brush.strokes = remapStrokes(state.brush.strokes, map);
  const rotDelta = kind === 'rotR' ? 90 : kind === 'rotL' ? -90 : 0;
  state.overlays = remapOverlays(state.overlays, map, rotDelta, 1);
  state.crop = newCr;

  if (kind === 'rotR') state.transform.rot = (rot + 90) % 360;
  if (kind === 'rotL') state.transform.rot = (rot + 270) % 360;
  if (kind === 'flipH') state.transform.flipH = !flipH;
  if (kind === 'flipV') state.transform.flipV = !flipV;

  if (state.cropping) {
    state.cropUI = { ...state.crop };
    positionCropRect();
  }
  invalidateMask();
  pushHistory();
  scheduleRender(0);
}

/* ---------- 브러시 ---------- */
function bindBrush() {
  const holder = $('#holder');
  let drawing = null;

  const toNorm = (e) => {
    const r = holder.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
  };

  holder.addEventListener('pointerdown', (e) => {
    if (state.tool !== 'brush' || !state.src || state.cropping) return;
    if (e.target.closest('.sel-box')) return;
    e.preventDefault();
    const p = toNorm(e);
    drawing = { points: [p], raf: false };
    holder.setPointerCapture?.(e.pointerId);
    const cv = $('#canvasResult');
    applyStroke(cv, {
      mode: state.brush.mode, size: state.brush.size / 100, strength: state.brush.strength, points: [p],
    });
  });

  holder.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = toNorm(e);
    const prev = drawing.points[drawing.points.length - 1];
    if (Math.hypot(p.x - prev.x, p.y - prev.y) < 0.004) return;
    drawing.points.push(p);
    const cv = $('#canvasResult');
    applyStroke(cv, {
      mode: state.brush.mode, size: state.brush.size / 100, strength: state.brush.strength,
      points: [prev, p],
    });
  });

  const end = () => {
    if (!drawing) return;
    const pts = drawing.points;
    drawing = null;
    if (pts.length) {
      state.brush.strokes.push({
        mode: state.brush.mode, size: state.brush.size / 100, strength: state.brush.strength, points: pts,
      });
      pushHistory();
      scheduleRender(10);
    }
  };
  holder.addEventListener('pointerup', end);
  holder.addEventListener('pointercancel', end);
  holder.addEventListener('pointerleave', end);
}

/* ---------- 오버레이 선택·이동 ---------- */
function selectedOverlay() {
  return state.overlays.find((o) => o.id === state.selected) || null;
}

function positionSelBox() {
  const box = $('#selBox');
  const layer = $('#selLayer');
  const o = selectedOverlay();
  const b = state.boxes.find((x) => x.id === state.selected);
  const toolOk = state.tool === 'text' || state.tool === 'sticker';
  if (!o || !b || !state.canvasW || state.cropping || !toolOk) {
    box.classList.remove('is-on');
    layer.hidden = true;
    return;
  }
  layer.hidden = false;
  box.classList.add('is-on');
  const holder = $('#holder');
  const W = holder.clientWidth;
  const H = holder.clientHeight;
  const sx = W / state.canvasW;
  const sy = H / state.canvasH;
  const w = b.w * sx;
  const h = b.h * sy;
  box.style.left = `${b.cx * sx - w / 2}px`;
  box.style.top = `${b.cy * sy - h / 2}px`;
  box.style.width = `${Math.max(12, w)}px`;
  box.style.height = `${Math.max(12, h)}px`;
  box.style.transform = `rotate(${b.rot}deg)`;
}

function bindOverlayDrag() {
  const box = $('#selBox');
  let drag = null;

  box.addEventListener('pointerdown', (e) => {
    const o = selectedOverlay();
    if (!o) return;
    e.preventDefault();
    e.stopPropagation();
    const holder = $('#holder').getBoundingClientRect();
    const isSize = e.target.classList.contains('sel-h');
    drag = {
      mode: isSize ? 'size' : 'move',
      sx: e.clientX,
      sy: e.clientY,
      ox: o.x,
      oy: o.y,
      osize: o.size,
      W: holder.width,
      H: holder.height,
    };
    box.setPointerCapture?.(e.pointerId);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  });

  const onMove = (e) => {
    if (!drag) return;
    const o = selectedOverlay();
    if (!o) return;
    if (drag.mode === 'move') {
      o.x = clamp(drag.ox + (e.clientX - drag.sx) / drag.W, -0.05, 1.05);
      o.y = clamp(drag.oy + (e.clientY - drag.sy) / drag.H, -0.05, 1.05);
    } else {
      const dist = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
      const dir = (e.clientX - drag.sx) + (e.clientY - drag.sy) >= 0 ? 1 : -1;
      o.size = clamp(drag.osize * (1 + (dir * dist) / Math.max(80, drag.H * 0.5)), 0.015, 1.2);
      if (state.tool === 'text') syncTextControls();
      if (state.tool === 'sticker') syncStickerControls();
    }
    positionSelBox();
    scheduleRender(24);
  };

  const onUp = () => {
    if (!drag) return;
    drag = null;
    window.removeEventListener('pointermove', onMove);
    pushHistory();
    scheduleRender(0);
  };
}

function addTextOverlay(text) {
  const o = {
    id: newId(), type: 'text', text: text.slice(0, 90),
    x: 0.5, y: 0.16, size: 0.075, color: '#ffffff', font: 'sans', weight: 800,
    outline: 35, outlineColor: '#12151a', shadow: true, rot: 0, opacity: 1,
  };
  state.overlays.push(o);
  state.selected = o.id;
  renderLayerList();
  syncTextControls();
  pushHistory();
  scheduleRender(0);
}

function addSticker(emoji) {
  const o = {
    id: newId(), type: 'sticker', text: emoji,
    x: 0.5, y: 0.5, size: 0.18, rot: 0, opacity: 1,
  };
  state.overlays.push(o);
  state.selected = o.id;
  syncStickerControls();
  pushHistory();
  scheduleRender(0);
}

function deleteSelected() {
  const o = selectedOverlay();
  if (!o) return;
  state.overlays = state.overlays.filter((x) => x.id !== o.id);
  state.selected = null;
  renderLayerList();
  syncTextControls();
  syncStickerControls();
  pushHistory();
  scheduleRender(0);
}

/* ---------- 텍스트·스티커 UI ---------- */
function sliderRow({ label, min, max, value, step = 1, fmt, onInput, onChange }) {
  const row = document.createElement('label');
  row.className = 'ctrl';
  row.innerHTML = `<span class="ctrl-head"><span>${label}</span><output></output></span>`;
  const input = document.createElement('input');
  input.type = 'range';
  input.min = min;
  input.max = max;
  input.step = step;
  input.value = value;
  const out = row.querySelector('output');
  const paint = () => {
    input.style.setProperty('--fill', `${((input.value - min) / (max - min)) * 100}%`);
    out.textContent = fmt ? fmt(Number(input.value)) : String(Math.round(Number(input.value)));
  };
  paint();
  input.addEventListener('input', () => {
    paint();
    onInput(Number(input.value));
  });
  input.addEventListener('change', () => onChange && onChange());
  row.appendChild(input);
  return row;
}

let textColorWrap = null;
function syncTextControls() {
  const wrap = $('#textControls');
  wrap.innerHTML = '';
  const o = selectedOverlay();
  const list = state.overlays.filter((x) => x.type === 'text');
  $('#textCount').textContent = list.length ? `${list.length}개` : '없음';
  if (!o || o.type !== 'text') {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = '텍스트를 넣으면 여기서 크기·회전·외곽선을 조절할 수 있어요. 사진 위에서 끌어 옮길 수 있습니다.';
    wrap.appendChild(p);
    return;
  }
  wrap.appendChild(sliderRow({
    label: '크기', min: 2, max: 26, value: Math.round(o.size * 100), fmt: (v) => `${v}%`,
    onInput: (v) => { o.size = v / 100; scheduleRender(30); }, onChange: pushHistory,
  }));
  wrap.appendChild(sliderRow({
    label: '회전', min: -45, max: 45, value: o.rot || 0, fmt: (v) => `${v}°`,
    onInput: (v) => { o.rot = v; scheduleRender(30); }, onChange: pushHistory,
  }));
  wrap.appendChild(sliderRow({
    label: '외곽선', min: 0, max: 100, value: o.outline || 0,
    onInput: (v) => { o.outline = v; scheduleRender(30); }, onChange: pushHistory,
  }));

  const fontRow = document.createElement('div');
  fontRow.className = 'chips';
  for (const f of FONTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + ((o.font || 'sans') === f.id ? ' is-on' : '');
    b.textContent = f.label;
    b.style.fontFamily = f.css;
    b.addEventListener('click', () => {
      o.font = f.id;
      syncTextControls();
      pushHistory();
      scheduleRender(0);
    });
    fontRow.appendChild(b);
  }
  wrap.appendChild(fontRow);
}

function syncStickerControls() {
  const wrap = $('#stickerControls');
  wrap.innerHTML = '';
  const o = selectedOverlay();
  if (!o || o.type !== 'sticker') {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = '스티커를 누르면 사진 가운데 붙습니다. 끌어서 옮기고, 오른쪽 아래 손잡이로 크기를 바꿉니다.';
    wrap.appendChild(p);
    return;
  }
  wrap.appendChild(sliderRow({
    label: '크기', min: 3, max: 60, value: Math.round(o.size * 100), fmt: (v) => `${v}%`,
    onInput: (v) => { o.size = v / 100; scheduleRender(30); }, onChange: pushHistory,
  }));
  wrap.appendChild(sliderRow({
    label: '회전', min: -180, max: 180, value: o.rot || 0, fmt: (v) => `${v}°`,
    onInput: (v) => { o.rot = v; scheduleRender(30); }, onChange: pushHistory,
  }));
}

function renderLayerList() {
  const wrap = $('#layerList');
  wrap.innerHTML = '';
  const list = state.overlays.filter((x) => x.type === 'text');
  for (const o of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'layer-item' + (o.id === state.selected ? ' is-on' : '');
    b.innerHTML = `<span class="lx">🔤</span><em></em>`;
    b.querySelector('em').textContent = o.text.split('\n')[0].slice(0, 24) || '(빈 텍스트)';
    b.addEventListener('click', () => {
      state.selected = o.id;
      renderLayerList();
      syncTextControls();
      scheduleRender(0);
    });
    wrap.appendChild(b);
  }
}

function buildTextColors() {
  textColorWrap = $('#textColors');
  textColorWrap.innerHTML = '';
  for (const c of TEXT_COLORS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = c;
    b.dataset.color = c;
    b.setAttribute('aria-label', `색 ${c}`);
    b.addEventListener('click', () => {
      const o = selectedOverlay();
      if (!o) return;
      o.color = c;
      $$('#textColors .swatch').forEach((s) => s.classList.toggle('is-on', s.dataset.color === c));
      pushHistory();
      scheduleRender(0);
    });
    textColorWrap.appendChild(b);
  }
}

/* ---------- 보정 UI ---------- */
function buildAdjustControls() {
  const wrap = $('#adjControls');
  wrap.innerHTML = '';
  for (const spec of ADJUST_SPEC) {
    wrap.appendChild(sliderRow({
      label: spec.label, min: spec.min, max: spec.max, value: state.adjust[spec.key],
      fmt: (v) => (v > 0 ? `+${v}` : String(v)),
      onInput: (v) => { state.adjust[spec.key] = v; scheduleRender(40); },
      onChange: pushHistory,
    }));
  }
  $$('#adjPresets .chip').forEach((b) => {
    const preset = ADJUST_PRESETS.find((p) => p.id === b.dataset.preset);
    const on = preset && ADJUST_SPEC.every((s) => Math.abs((state.adjust[s.key] || 0) - (preset.values[s.key] || 0)) < 1);
    b.classList.toggle('is-on', !!on);
  });
}
function buildAdjustPresets() {
  const wrap = $('#adjPresets');
  wrap.innerHTML = '';
  for (const p of ADJUST_PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.preset = p.id;
    b.textContent = p.label;
    b.addEventListener('click', () => {
      state.adjust = { ...defaultAdjust(), ...p.values };
      buildAdjustControls();
      pushHistory();
      scheduleRender(0);
    });
    wrap.appendChild(b);
  }
}

/* ---------- 브러시 UI ---------- */
function buildBrushControls() {
  const wrap = $('#brushControls');
  wrap.innerHTML = '';
  wrap.appendChild(sliderRow({
    label: '붓 크기', min: 1, max: 25, value: state.brush.size, fmt: (v) => `${v}%`,
    onInput: (v) => { state.brush.size = v; }, onChange: () => {},
  }));
  wrap.appendChild(sliderRow({
    label: '강도', min: 10, max: 100, value: state.brush.strength,
    onInput: (v) => { state.brush.strength = v; }, onChange: () => {},
  }));
  $$('#brushMode button').forEach((b) => b.classList.toggle('is-on', b.dataset.mode === state.brush.mode));
}

/* ---------- AI UI ---------- */
function updateAIBadge() {
  const badge = $('#aiBadge');
  const desc = $('#aiDesc');
  const st = getModelState();
  const src = state.ai.maskSource;
  const map = {
    idle: ['대기', ''],
    loading: ['준비 중', 'badge loading'],
    ready: ['기기 내 모델', 'badge ready'],
    fallback: ['간이 모드', 'badge fallback'],
  };
  const [label, cls] = map[st] || map.idle;
  badge.textContent = label;
  badge.className = `badge ${cls ? cls.replace('badge ', '') : ''}`;
  if (state.ai.mode !== 'none') {
    const modeLabel = { cutout: '인물 누끼', replace: '배경 교체', blur: '배경 흐림', exposure: '이중노출' }[state.ai.mode];
    desc.textContent = src === 'fallback'
      ? `${modeLabel} 적용 중 — 모델을 불러오지 못해 간이 마스크로 처리했습니다. 네트워크가 되면 자동으로 정확한 누끼로 다시 계산됩니다.`
      : `${modeLabel} 적용 중 — 사진은 이 브라우저 안에서만 처리됩니다.`;
  } else {
    desc.textContent = 'MediaPipe WASM 모델이 처음 한 번만 내려오고, 사진은 기기 밖으로 나가지 않습니다. 서버·토큰 비용 0원.';
  }
}

function buildAIBackgrounds() {
  const wrap = $('#bgGrid');
  wrap.innerHTML = '';
  for (const bg of BG_PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bg-card' + (state.ai.mode === 'replace' && !state.ai.bgImage && state.ai.bgId === bg.id ? ' is-on' : '');
    b.dataset.bg = bg.id;
    const c = makeCanvas(120, 90);
    drawBackground(c.getContext('2d'), 120, 90, bg.id);
    b.appendChild(c);
    const s = document.createElement('span');
    s.textContent = bg.label;
    b.appendChild(s);
    b.addEventListener('click', () => {
      state.ai.mode = 'replace';
      state.ai.bgId = bg.id;
      state.ai.bgImage = null;
      syncAIUI();
      pushHistory();
      scheduleRender(0);
    });
    wrap.appendChild(b);
  }
}

function syncAIUI() {
  $$('#bgGrid .bg-card').forEach((b) => {
    b.classList.toggle('is-on', state.ai.mode === 'replace' && !state.ai.bgImage && b.dataset.bg === state.ai.bgId);
  });
  const blend = $('#expBlend');
  if (blend.options.length === 0) {
    for (const m of BLEND_MODES) {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.label;
      blend.appendChild(o);
    }
  }
  blend.value = state.ai.blend;
  buildAIBlurControls();
  updateAIBadge();
}

function buildAIBlurControls() {
  const blurWrap = $('#aiBlurControls');
  blurWrap.innerHTML = '';
  blurWrap.appendChild(sliderRow({
    label: '배경 흐림 정도', min: 2, max: 40, value: state.ai.blur,
    onInput: (v) => {
      state.ai.blur = v;
      state.ai.mode = 'blur';
      scheduleRender(40);
    },
    onChange: pushHistory,
  }));
  const expWrap = $('#aiExpControls');
  expWrap.innerHTML = '';
  expWrap.appendChild(sliderRow({
    label: '이중노출 세기', min: 10, max: 100, value: Math.round(state.ai.opacity * 100), fmt: (v) => `${v}%`,
    onInput: (v) => {
      state.ai.opacity = v / 100;
      state.ai.mode = 'exposure';
      scheduleRender(40);
    },
    onChange: pushHistory,
  }));
}

/* ---------- 콜라주 UI ---------- */
function buildCollageUI() {
  $$('#cutCount button').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.n) === state.collage.count));
  const lw = $('#layoutChips');
  lw.innerHTML = '';
  for (const l of COLLAGE_PRESETS(state.collage.count)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (state.collage.layout === l.id ? ' is-on' : '');
    b.textContent = l.label;
    b.addEventListener('click', () => {
      state.collage.layout = l.id;
      buildCollageUI();
      if (state.mode === 'collage') { pushHistory(); scheduleRender(0); }
      else layoutStage();
    });
    lw.appendChild(b);
  }
  const fw = $('#frameChips');
  fw.innerHTML = '';
  for (const f of COLLAGE_FRAMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (state.collage.frame === f.id ? ' is-on' : '');
    b.textContent = f.label;
    b.addEventListener('click', () => {
      state.collage.frame = f.id;
      buildCollageUI();
      if (state.mode === 'collage') { pushHistory(); scheduleRender(0); }
    });
    fw.appendChild(b);
  }
  // 슬롯
  const slots = $('#slots');
  slots.innerHTML = '';
  for (let i = 0; i < state.collage.count; i++) {
    const d = document.createElement('div');
    d.className = 'slot';
    const photo = state.collage.photos[i] || (i === 0 ? state.src : null);
    if (photo) {
      const img = document.createElement('img');
      img.src = thumbOf(photo);
      img.alt = `${i + 1}번 컷`;
      d.appendChild(img);
    } else {
      d.textContent = `${i + 1}컷`;
    }
    if (state.collage.photos[i]) {
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '✕';
      del.setAttribute('aria-label', `${i + 1}번 사진 빼기`);
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        state.collage.photos.splice(i, 1);
        buildCollageUI();
        if (state.mode === 'collage') { pushHistory(); scheduleRender(0); }
      });
      d.appendChild(del);
    }
    slots.appendChild(d);
  }
  // 간격 · 문구
  const cw = $('#collageControls');
  if (!cw.dataset.built) {
    cw.appendChild(sliderRow({
      label: '컷 사이 간격', min: 0, max: 8, value: state.collage.gap, fmt: (v) => `${v}%`,
      onInput: (v) => { state.collage.gap = v; if (state.mode === 'collage') scheduleRender(50); },
      onChange: () => { if (state.mode === 'collage') pushHistory(); },
    }));
    cw.dataset.built = '1';
  }
  const cap = $('#collageCaption');
  if (document.activeElement !== cap) cap.value = state.collage.caption;
  const dt = $('#collageDate');
  if (document.activeElement !== dt) dt.value = state.collage.date;
  const m = collageMetrics({ layout: state.collage.layout, frame: state.collage.frame, gap: state.collage.gap });
  $('#collageInfo').textContent = `${state.collage.count}컷 · ${m.cols}×${m.rows}`;
}

const thumbCache = new WeakMap();
function thumbOf(img) {
  if (!img) return '';
  let url = thumbCache.get(img);
  if (url) return url;
  const c = makeCanvas(120, 120);
  const ctx = c.getContext('2d');
  const iw = img.width || img.naturalWidth;
  const ih = img.height || img.naturalHeight;
  const s = Math.max(120 / iw, 120 / ih);
  ctx.drawImage(img, (120 - iw * s) / 2, (120 - ih * s) / 2, iw * s, ih * s);
  url = c.toDataURL('image/jpeg', 0.7);
  thumbCache.set(img, url);
  return url;
}

function COLLAGE_PRESETS(n) {
  return COLLAGE_LAYOUTS[n] || COLLAGE_LAYOUTS[4];
}

/* ---------- 히스토리 ---------- */
function snapshot() {
  return JSON.stringify({
    transform: state.transform,
    crop: state.crop,
    styleId: state.styleId,
    params: state.params,
    texts: state.texts,
    adjust: state.adjust,
    strokes: state.brush.strokes,
    overlays: state.overlays,
    mode: state.mode,
    collage: { ...state.collage, photos: undefined },
    ai: {
      mode: state.ai.mode, bgId: state.ai.bgId, blur: state.ai.blur,
      blend: state.ai.blend, opacity: state.ai.opacity,
    },
  });
}

function pushHistory() {
  if (!state.src) return;
  const snap = snapshot();
  if (state.history[state.hIndex] === snap) return;
  state.history = state.history.slice(0, state.hIndex + 1);
  state.history.push(snap);
  if (state.history.length > 80) state.history.shift();
  state.hIndex = state.history.length - 1;
  updateHistoryUI();
}

function updateHistoryUI() {
  $('#undoBtn').disabled = state.hIndex <= 0;
  $('#redoBtn').disabled = state.hIndex >= state.history.length - 1;
}

function restoreSnapshot(snap) {
  const o = JSON.parse(snap);
  state.transform = o.transform;
  state.crop = o.crop;
  state.styleId = o.styleId;
  state.params = o.params;
  state.texts = o.texts;
  state.adjust = o.adjust;
  state.brush.strokes = o.strokes;
  state.overlays = o.overlays;
  state.mode = o.mode;
  Object.assign(state.collage, o.collage);
  Object.assign(state.ai, o.ai);
  invalidateMask();
  if (!state.overlays.find((x) => x.id === state.selected)) state.selected = null;
  syncAllUI();
  scheduleRender(0);
}

function undo() {
  if (state.hIndex <= 0) return;
  state.hIndex -= 1;
  restoreSnapshot(state.history[state.hIndex]);
  updateHistoryUI();
  toast('실행 취소');
}
function redo() {
  if (state.hIndex >= state.history.length - 1) return;
  state.hIndex += 1;
  restoreSnapshot(state.history[state.hIndex]);
  updateHistoryUI();
  toast('다시 실행');
}

function syncAllUI() {
  if (STYLES[state.styleId].cat !== state.cat) state.cat = STYLES[state.styleId].cat;
  buildStyleTabs();
  buildStyleGrid();
  updateStyleSelection();
  buildControls();
  buildTexts();
  buildAdjustControls();
  buildBrushControls();
  buildCollageUI();
  syncAIUI();
  renderLayerList();
  syncTextControls();
  syncStickerControls();
  updateCompareUI();
  updateCropInfo();
  if (state.tool === 'transform' && !state.cropping) startCropping();
}

/* ---------- 도구 전환 ---------- */
function setTool(id) {
  if (state.tool === 'transform' && id !== 'transform' && state.cropping) {
    commitCrop();
  }
  state.tool = id;
  $$('.tool').forEach((b) => {
    const on = b.dataset.tool === id;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  $$('.p-sec').forEach((s) => { s.hidden = s.dataset.panel !== id; });
  const titles = {
    style: '스타일', adjust: '세부 보정', transform: '자르기 · 회전', brush: '모자이크 · 블러',
    text: '텍스트', sticker: '스티커', ai: 'AI 인물 누끼', collage: '콜라주 · 인생네컷',
  };
  $('#panelTitle').textContent = titles[id] || '';
  if (window.matchMedia('(max-width: 900px)').matches) {
    $('#panel').classList.add('is-open');
    requestAnimationFrame(() => { updateSheet(); layoutStage(); });
    setTimeout(() => { updateSheet(); layoutStage(); }, 280);
  }

  if (id === 'transform') startCropping();
  else if (state.cropping) stopCropping(false);

  if (id === 'ai') {
    updateAIBadge();
    prepareModel(() => updateAIBadge());
  }
  if (id === 'collage') buildCollageUI();
  if (id === 'text') { renderLayerList(); syncTextControls(); }
  if (id === 'sticker') syncStickerControls();
}

/* ---------- 이미지 불러오기 ---------- */
function loadImgEl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 읽지 못했어요'));
    img.src = src;
  });
}

async function decodeFile(file) {
  if (window.createImageBitmap) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) { /* fallback */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await loadImgEl(url);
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
    const img = await decodeFile(file);
    setImage(img, file.name || '사진');
  } catch (e) {
    console.error(e);
    toast('사진을 읽지 못했어요. 다른 사진으로 시도해 주세요.');
  }
}

async function loadSample(path) {
  try {
    const img = await loadImgEl(path);
    setImage(img, path.split('/').pop());
  } catch (e) {
    console.error(e);
    toast('샘플 사진을 불러오지 못했어요.');
  }
}

function setImage(src, name) {
  const w = src.width || src.naturalWidth;
  const h = src.height || src.naturalHeight;
  if (!w || !h) { toast('이미지 크기를 읽지 못했어요.'); return; }

  state.src = src;
  state.srcW = w;
  state.srcH = h;
  state.name = name || '사진';
  state.transform = { rot: 0, flipH: false, flipV: false };
  state.crop = { x: 0, y: 0, w: 1, h: 1 };
  state.cropUI = { x: 0, y: 0, w: 1, h: 1 };
  state.cropRatio = null;
  state.mode = 'single';
  state.overlays = [];
  state.selected = null;
  state.brush.strokes = [];
  state.adjust = defaultAdjust();
  state.ai.mode = 'none';
  state.ai.bgImage = null;
  state.ai.exposure = null;
  state.collage.photos = [];
  state.thumbURL = {};
  invalidateMask();
  state.history = [];
  state.hIndex = -1;

  $('#empty').hidden = true;
  $('#fileName').textContent = state.name;
  $('#fileMeta').textContent = `원본 ${w}×${h}px`;
  $('#saveBtn').disabled = false;
  $('#resetBtn').disabled = false;
  if (window.matchMedia('(max-width: 900px)').matches) {
    setTimeout(() => $('#stage').scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
  }

  syncAllUI();
  pushHistory();
  scheduleRender(0);
  buildThumbs();
  setTimeout(layoutStage, 60);
}

/* ---------- 저장 ---------- */
async function savePNG() {
  if (!state.src) { toast('먼저 사진을 올려 주세요'); return; }
  const btns = [$('#saveBtn')];
  btns.forEach((b) => (b.disabled = true));
  const busy = $('#busy');
  $('#busyText').textContent = '고해상도로 저장하는 중…';
  busy.hidden = false;
  await raf();
  try {
    if (needsMask() && !state.ai.mask) await ensureMask();
    const res = renderScene(SAVE_MAX, {});
    const blob = await new Promise((r) => res.canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('png encode failed');
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
    const tag = state.mode === 'collage' ? `collage${state.collage.count}` : state.styleId;
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = `photo-fun-studio_${tag}_${stamp}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    toast(`PNG 저장 완료 · ${res.canvas.width}×${res.canvas.height}px`);
  } catch (e) {
    console.error(e);
    toast('저장에 실패했어요. 잠시 뒤 다시 시도해 주세요.');
  } finally {
    busy.hidden = true;
    btns.forEach((b) => (b.disabled = false));
  }
}

/* ---------- 이벤트 ---------- */
function bindEvents() {
  const fileInput = $('#fileInput');
  fileInput.addEventListener('change', () => {
    if (fileInput.files?.[0]) loadFile(fileInput.files[0]);
    fileInput.value = '';
  });
  const openFile = () => fileInput.click();
  $('#openBtn').addEventListener('click', openFile);
  $$('.sample').forEach((b) => b.addEventListener('click', () => loadSample(b.dataset.sample)));

  // 드래그 & 드롭 · 붙여넣기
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
      if (it.type?.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) { e.preventDefault(); loadFile(f); return; }
      }
    }
  });

  // 도구
  $$('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('#panelClose').addEventListener('click', () => {
    $('#panel').classList.remove('is-open');
    updateSheet();
    layoutStage();
    setTimeout(() => { updateSheet(); layoutStage(); }, 280);
  });

  // 저장 · 히스토리
  $('#saveBtn').addEventListener('click', savePNG);
  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);
  $('#resetBtn').addEventListener('click', resetAll);

  // 비교
  $('#compareBtn').addEventListener('click', () => {
    state.compare = !state.compare;
    updateCompareUI();
    toast(state.compare ? '비포/애프터 — 가운데 선을 끌어 보세요' : '편집 결과만 보기');
  });
  const hold = $('#holdBtn');
  const showOriginal = (on) => $('#holder').classList.toggle('show-original', on);
  hold.addEventListener('pointerdown', (e) => { e.preventDefault(); if (state.src) showOriginal(true); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => hold.addEventListener(ev, () => showOriginal(false)));
  hold.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') showOriginal(true); });
  hold.addEventListener('keyup', () => showOriginal(false));

  const holder = $('#holder');
  let splitDrag = false;
  const setSplit = (clientX) => {
    const r = holder.getBoundingClientRect();
    if (!r.width) return;
    state.split = clamp((clientX - r.left) / r.width, 0, 1);
    applySplit();
  };
  holder.addEventListener('pointerdown', (e) => {
    if (!state.compare || state.cropping || !state.src) return;
    if (state.tool === 'brush') return;
    if (e.target.closest('.sel-box') || e.target.closest('.crop-layer')) return;
    splitDrag = true;
    holder.setPointerCapture?.(e.pointerId);
    setSplit(e.clientX);
  });
  holder.addEventListener('pointermove', (e) => { if (splitDrag) setSplit(e.clientX); });
  ['pointerup', 'pointercancel'].forEach((ev) => holder.addEventListener(ev, () => { splitDrag = false; }));
  $('#divider').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      state.split = clamp(state.split + (e.key === 'ArrowRight' ? 0.04 : -0.04), 0, 1);
      applySplit();
    }
  });

  // 스타일 기본값
  $('#styleReset').addEventListener('click', () => {
    const st = STYLES[state.styleId];
    state.params[st.id] = { ...(st.defaults || {}) };
    const td = { ...(st.textDefaults || {}) };
    if (st.id === 'polaroid') td.date = todayStr();
    state.texts[st.id] = td;
    buildControls();
    buildTexts();
    pushHistory();
    scheduleRender(0);
    toast('이 스타일을 기본값으로 되돌렸어요');
  });

  // 자르기
  $('#ratioChips').innerHTML = '';
  for (const r of [
    { id: '', label: '자유' },
    { id: '1', label: '1:1' },
    { id: '1.3333', label: '4:3' },
    { id: '1.7778', label: '16:9' },
    { id: '0.75', label: '3:4' },
    { id: '0.5625', label: '9:16' },
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (r.id === '' ? ' is-on' : '');
    b.dataset.ratio = r.id;
    b.textContent = r.label;
    b.addEventListener('click', () => setCropRatio(r.id ? Number(r.id) : null));
    $('#ratioChips').appendChild(b);
  }
  $('#rotL').addEventListener('click', () => applyOrientation('rotL'));
  $('#rotR').addEventListener('click', () => applyOrientation('rotR'));
  $('#flipH').addEventListener('click', () => applyOrientation('flipH'));
  $('#flipV').addEventListener('click', () => applyOrientation('flipV'));
  $('#cropApply').addEventListener('click', () => stopCropping(true));
  $('#cropCancel').addEventListener('click', () => {
    state.cropUI = { ...state.crop };
    positionCropRect();
    stopCropping(false);
  });
  bindCropDrag();

  // 브러시
  $$('#brushMode button').forEach((b) => b.addEventListener('click', () => {
    state.brush.mode = b.dataset.mode;
    $$('#brushMode button').forEach((x) => x.classList.toggle('is-on', x === b));
  }));
  $('#brushUndo').addEventListener('click', () => {
    if (!state.brush.strokes.length) { toast('지울 자국이 없어요'); return; }
    state.brush.strokes.pop();
    pushHistory();
    scheduleRender(0);
  });
  $('#brushClear').addEventListener('click', () => {
    if (!state.brush.strokes.length) { toast('지울 자국이 없어요'); return; }
    state.brush.strokes = [];
    pushHistory();
    scheduleRender(0);
  });
  bindBrush();

  // 텍스트
  $('#textInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addTextFromInput(); }
  });
  $('#textAdd').addEventListener('click', addTextFromInput);
  $('#textDelete').addEventListener('click', deleteSelected);
  $('#textColors').addEventListener('click', (e) => {
    const b = e.target.closest('.swatch');
    if (!b) return;
    const o = selectedOverlay();
    if (!o || o.type !== 'text') return;
    o.color = b.dataset.color;
    $$('#textColors .swatch').forEach((s) => s.classList.toggle('is-on', s === b));
    pushHistory();
    scheduleRender(0);
  });
  buildTextColors();

  // 스티커
  const grid = $('#emojiGrid');
  grid.innerHTML = '';
  for (const e of STICKERS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = e;
    b.setAttribute('aria-label', `스티커 ${e}`);
    b.addEventListener('click', () => addSticker(e));
    grid.appendChild(b);
  }
  $('#stickerDelete').addEventListener('click', deleteSelected);

  // AI
  $('#aiCutout').addEventListener('click', async () => {
    if (state.mode === 'collage') { toast('콜라주 모드에서는 AI 누끼를 쓸 수 없어요. 일반 편집으로 돌아가 주세요.'); return; }
    state.ai.mode = 'cutout';
    syncAIUI();
    updateAIBadge();
    pushHistory();
    scheduleRender(0);
  });
  $('#bgUpload').addEventListener('click', () => $('#bgInput').click());
  $('#bgInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const img = await decodeFile(f);
      state.ai.bgImage = img;
      state.ai.mode = 'replace';
      syncAIUI();
      pushHistory();
      scheduleRender(0);
      toast('내 배경으로 교체했어요');
    } catch (err) { toast('배경 사진을 읽지 못했어요'); }
  });
  $('#expUpload').addEventListener('click', () => $('#expInput').click());
  $('#expInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const img = await decodeFile(f);
      state.ai.exposure = img;
      state.ai.mode = 'exposure';
      syncAIUI();
      pushHistory();
      scheduleRender(0);
      toast('이중노출 사진을 겹쳤어요');
    } catch (err) { toast('사진을 읽지 못했어요'); }
  });
  $('#expBlend').addEventListener('change', (e) => {
    state.ai.blend = e.target.value;
    state.ai.mode = 'exposure';
    pushHistory();
    scheduleRender(0);
  });
  $('#aiOff').addEventListener('click', () => {
    state.ai.mode = 'none';
    syncAIUI();
    pushHistory();
    scheduleRender(0);
  });

  // 콜라주
  $$('#cutCount button').forEach((b) => b.addEventListener('click', () => {
    state.collage.count = Number(b.dataset.n);
    const list = COLLAGE_PRESETS(state.collage.count);
    if (!list.find((l) => l.id === state.collage.layout)) state.collage.layout = list[0].id;
    buildCollageUI();
    if (state.mode === 'collage') { pushHistory(); scheduleRender(0); } else layoutStage();
  }));
  $('#collageAdd').addEventListener('click', () => $('#collageInput').click());
  $('#collageInput').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    for (const f of files) {
      if (state.collage.photos.length >= state.collage.count) break;
      try { state.collage.photos.push(await decodeFile(f)); } catch (err) { /* skip */ }
    }
    if (!state.collage.photos.length && files[0]) {
      try { state.collage.photos.push(await decodeFile(files[0])); } catch (err) { /* skip */ }
    }
    buildCollageUI();
    if (state.mode === 'collage') { pushHistory(); scheduleRender(0); }
    toast(`${state.collage.photos.length}장을 넣었어요`);
  });
  $('#collageApply').addEventListener('click', () => {
    if (!state.src) { toast('먼저 사진을 올려 주세요'); return; }
    if (state.cropping) commitCrop();
    state.mode = 'collage';
    if (state.ai.mode !== 'none') state.ai.mode = 'none';
    syncAIUI();
    buildCollageUI();
    pushHistory();
    layoutStage();
    scheduleRender(0);
    toast(`${state.collage.count}컷 콜라주로 만들었어요`);
  });
  $('#collageOff').addEventListener('click', () => {
    state.mode = 'single';
    invalidateMask();
    pushHistory();
    layoutStage();
    scheduleRender(0);
  });
  $('#collageCaption').addEventListener('input', (e) => {
    state.collage.caption = e.target.value;
    if (state.mode === 'collage') scheduleRender(80);
  });
  $('#collageDate').addEventListener('input', (e) => {
    state.collage.date = e.target.value;
    if (state.mode === 'collage') scheduleRender(80);
  });

  // 보정
  buildAdjustPresets();
  $('#adjReset').addEventListener('click', () => {
    state.adjust = defaultAdjust();
    buildAdjustControls();
    pushHistory();
    scheduleRender(0);
  });

  // 오버레이 드래그
  bindOverlayDrag();

  // 선택 해제
  holder.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.sel-box')) return;
    if (state.selected) {
      state.selected = null;
      positionSelBox();
      renderLayerList();
      syncTextControls();
      syncStickerControls();
    }
  });

  // 키보드
  window.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    const meta = e.ctrlKey || e.metaKey;
    if (meta && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (meta && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (meta && e.key.toLowerCase() === 's') { e.preventDefault(); savePNG(); }
  });

  window.addEventListener('resize', debounce(() => { layoutStage(); positionSelBox(); }, 120));
}

function addTextFromInput() {
  const el = $('#textInput');
  const v = el.value.trim();
  if (!v) { toast('문구를 입력해 주세요'); el.focus(); return; }
  addTextOverlay(v);
  el.value = '';
  toast('텍스트를 넣었어요 — 사진 위에서 끌어 옮겨 보세요');
}

function resetAll() {
  if (!state.src) return;
  state.transform = { rot: 0, flipH: false, flipV: false };
  state.crop = { x: 0, y: 0, w: 1, h: 1 };
  state.cropUI = { x: 0, y: 0, w: 1, h: 1 };
  state.cropRatio = null;
  state.adjust = defaultAdjust();
  state.brush.strokes = [];
  state.overlays = [];
  state.selected = null;
  state.ai.mode = 'none';
  state.ai.bgImage = null;
  state.ai.exposure = null;
  state.mode = 'single';
  state.styleId = 'pencil';
  state.params = freshParams();
  state.texts = freshTexts();
  state.collage.photos = [];
  invalidateMask();
  if (state.cropping) { state.cropping = false; $('#cropLayer').hidden = true; }
  syncAllUI();
  pushHistory();
  layoutStage();
  scheduleRender(0);
  toast('원본 상태로 되돌렸어요');
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* ---------- 시작 ---------- */
function init() {
  if (!window.matchMedia('(max-width: 900px)').matches) {
    $('#panel').classList.add('is-open');
  }
  buildStyleTabs();
  buildStyleGrid();
  buildControls();
  buildTexts();
  buildAdjustControls();
  buildBrushControls();
  buildAIBackgrounds();
  buildCollageUI();
  syncAIUI();
  syncTextControls();
  syncStickerControls();
  bindEvents();
  updateCompareUI();
  updateHistoryUI();
  initGate();
  layoutStage();
  window.addEventListener('load', () => layoutStage());
  // 디버깅·검증용 상태 노출 (사진 데이터는 담기지 않음)
  window.__pfs = state;
}

init();
