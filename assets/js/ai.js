/* =========================================================
   PHOTO FUN STUDIO — 브라우저 내장 AI (토큰 0원)
   MediaPipe Selfie Segmentation(WASM)으로 인물을 분리합니다.
   모델을 못 불러오면 간이(타원) 마스크로 안전하게 대체합니다.
   ========================================================= */

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';

export const BG_PRESETS = [
  { id: 'sunset', label: '노을', kind: 'gradient' },
  { id: 'midnight', label: '미드나잇', kind: 'gradient' },
  { id: 'cream', label: '크림', kind: 'gradient' },
  { id: 'mint', label: '민트', kind: 'gradient' },
  { id: 'studio-white', label: '화이트 스튜디오', kind: 'studio' },
  { id: 'studio-dark', label: '다크 스튜디오', kind: 'studio' },
  { id: 'neon', label: '네온', kind: 'neon' },
  { id: 'neon-grid', label: '네온 그리드', kind: 'neon' },
  { id: 'court', label: '농구 코트', kind: 'court' },
];

export const BLEND_MODES = [
  { id: 'screen', label: '스크린' },
  { id: 'lighten', label: '밝게' },
  { id: 'overlay', label: '오버레이' },
  { id: 'soft-light', label: '소프트 라이트' },
  { id: 'multiply', label: '멀티플라이' },
];

let modulePromise = null;
let segmenterPromise = null;
let segmenter = null;
let modelState = 'idle'; // idle | loading | ready | fallback
let lastError = '';
let queue = Promise.resolve();

export function getModelState() {
  return modelState;
}
export function getLastError() {
  return lastError;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** CDN 모듈과 모델을 준비합니다. 실패하면 fallback 상태로 남습니다. */
export async function prepareModel(onState) {
  if (modelState === 'ready') {
    onState?.('ready');
    return true;
  }
  if (modelState === 'fallback') {
    onState?.('fallback');
    return false;
  }
  if (segmenterPromise) {
    onState?.('loading');
    try {
      await segmenterPromise;
      onState?.(modelState);
      return modelState === 'ready';
    } catch (e) {
      onState?.('fallback');
      return false;
    }
  }
  modelState = 'loading';
  onState?.('loading');
  segmenterPromise = (async () => {
    if (!modulePromise) modulePromise = import(/* @vite-ignore */ `${CDN}/vision_bundle.mjs`);
    const mod = await modulePromise;
    const fileset = await mod.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    const make = (delegate) =>
      mod.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'IMAGE',
        outputCategoryMask: true,
        outputConfidenceMasks: true,
      });
    try {
      segmenter = await make('GPU');
    } catch (e) {
      lastError = String(e?.message || e);
      segmenter = await make('CPU');
    }
    return segmenter;
  })();

  try {
    await segmenterPromise;
    modelState = 'ready';
    onState?.('ready');
    return true;
  } catch (e) {
    lastError = String(e?.message || e);
    console.warn('[ai] 모델 로드 실패 → 간이 누끼로 대체', e);
    modelState = 'fallback';
    segmenter = null;
    segmenterPromise = null;
    onState?.('fallback');
    return false;
  }
}

function smoothstep(lo, hi, v) {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

/** 마스크 배열의 극성 판별: 인물은 보통 아래·가운데에 많다. */
function looksInverted(mask, w, h) {
  const rect = (x0, y0, x1, y1) => {
    let sum = 0, n = 0;
    for (let y = Math.floor(y0 * h); y < Math.floor(y1 * h); y += 2) {
      for (let x = Math.floor(x0 * w); x < Math.floor(x1 * w); x += 2) {
        sum += mask[y * w + x];
        n += 1;
      }
    }
    return n ? sum / n : 0;
  };
  const center = rect(0.35, 0.55, 0.65, 0.95);
  const corners =
    (rect(0, 0, 0.14, 0.14) + rect(0.86, 0, 1, 0.14) + rect(0, 0.86, 0.14, 1) + rect(0.86, 0.86, 1, 1)) / 4;
  return corners > center + 0.02;
}

function maskFromFloat(mask, w, h, invert) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < w * h; i++) {
    const raw = mask[i] <= 1.0001 ? mask[i] : mask[i] / 255;
    let v = invert ? 1 - raw : raw;
    v = smoothstep(0.28, 0.62, v);
    const a = Math.round(v * 255);
    const q = i * 4;
    d[q] = 255;
    d[q + 1] = 255;
    d[q + 2] = 255;
    d[q + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function featherMask(canvas, radius = 1) {
  const w = canvas.width;
  const h = canvas.height;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  ctx.filter = `blur(${radius}px)`;
  ctx.drawImage(canvas, 0, 0);
  ctx.filter = 'none';
  return out;
}

function fallbackMask(w, h) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const cx = 0.5, cy = 0.56, rx = 0.36, ry = 0.6;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (x / w - cx) / rx;
      const ny = (y / h - cy) / ry;
      const r = Math.sqrt(nx * nx + ny * ny);
      const a = Math.round(smoothstep(1.12, 0.78, r) * 255);
      const q = (y * w + x) * 4;
      d[q] = 255;
      d[q + 1] = 255;
      d[q + 2] = 255;
      d[q + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * 사진에서 인물 마스크(알파)를 계산합니다.
 * @returns {Promise<{canvas: HTMLCanvasElement, source: 'model'|'fallback', ms: number}>}
 */
export async function buildMask(baseCanvas) {
  const t0 = performance.now();
  const maxSide = 512;
  const scale = Math.min(1, maxSide / Math.max(baseCanvas.width, baseCanvas.height));
  const input = makeCanvas(baseCanvas.width * scale, baseCanvas.height * scale);
  input.getContext('2d').drawImage(baseCanvas, 0, 0, input.width, input.height);

  if (!segmenter) {
    await prepareModel();
  }
  if (!segmenter) {
    return { canvas: fallbackMask(256, 256), source: 'fallback', ms: performance.now() - t0 };
  }

  const task = async () => {
    const res = segmenter.segment(input);
    let float = null;
    let mw = 0;
    let mh = 0;
    let category = null;
    try {
      if (res.confidenceMasks && res.confidenceMasks.length) {
        const m = res.confidenceMasks[res.confidenceMasks.length - 1];
        mw = m.width;
        mh = m.height;
        float = m.getAsFloat32Array();
      } else if (res.categoryMask) {
        const cm = res.categoryMask;
        mw = cm.width;
        mh = cm.height;
        category = cm.getAsUint8Array();
      }
    } finally {
      res.confidenceMasks?.forEach((m) => m.close?.());
      res.categoryMask?.close?.();
    }
    if (float) {
      const invert = looksInverted(float, mw, mh);
      return { canvas: featherMask(maskFromFloat(float, mw, mh, invert), 1.2), source: 'model', meta: { mw, mh, len: float.length, invert } };
    }
    if (category) {
      const c = makeCanvas(mw, mh);
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(mw, mh);
      for (let i = 0; i < mw * mh; i++) {
        const q = i * 4;
        img.data[q] = 255;
        img.data[q + 1] = 255;
        img.data[q + 2] = 255;
        img.data[q + 3] = category[i] ? 255 : 0;
      }
      ctx.putImageData(img, 0, 0);
      return { canvas: featherMask(c, 1.5), source: 'model' };
    }
    return { canvas: fallbackMask(256, 256), source: 'fallback', meta: { mw, mh } };
  };

  const run = queue.then(task, task);
  queue = run.catch(() => {});
  try {
    const out = await run;
    return { ...out, ms: performance.now() - t0 };
  } catch (e) {
    console.warn('[ai] segmentation 실패 → 간이 누끼', e);
    return { canvas: fallbackMask(256, 256), source: 'fallback', ms: performance.now() - t0 };
  }
}

/* ---------- 배경 그리기 ---------- */

export function drawBackground(ctx, W, H, bgId) {
  const s = Math.min(W, H);
  if (bgId === 'sunset') {
    const g = ctx.createLinearGradient(0, 0, W * 0.35, H);
    g.addColorStop(0, '#ff9a4d');
    g.addColorStop(0.48, '#ff5f6d');
    g.addColorStop(1, '#3b1d5e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const sun = ctx.createRadialGradient(W * 0.72, H * 0.2, 0, W * 0.72, H * 0.2, s * 0.5);
    sun.addColorStop(0, 'rgba(255,240,200,.9)');
    sun.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);
  } else if (bgId === 'midnight') {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.35, 0, W * 0.5, H * 0.5, s * 1.05);
    g.addColorStop(0, '#2c5364');
    g.addColorStop(0.55, '#17232e');
    g.addColorStop(1, '#070a0d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 90; i++) {
      const x = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
      const y = ((Math.sin(i * 78.233) * 12345.6789) % 1 + 1) % 1;
      const r = 0.4 + (((i * 7) % 5) / 5) * 1.4;
      ctx.beginPath();
      ctx.arc(x * W, y * H * 0.7, r * (s / 700), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (bgId === 'cream') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#fff7e6');
    g.addColorStop(0.5, '#f9d9a0');
    g.addColorStop(1, '#e8a87c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.3, H * 0.25, 0, W * 0.3, H * 0.25, s * 0.7);
    glow.addColorStop(0, 'rgba(255,255,255,.75)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  } else if (bgId === 'mint') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#d7f9ec');
    g.addColorStop(0.55, '#8ee0c5');
    g.addColorStop(1, '#2f8f7b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else if (bgId === 'studio-white') {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.5, s * 0.95);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.62, '#eef1f5');
    g.addColorStop(1, '#c9d0da');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else if (bgId === 'studio-dark') {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.36, 0, W * 0.5, H * 0.5, s * 0.95);
    g.addColorStop(0, '#4a5260');
    g.addColorStop(0.5, '#22262e');
    g.addColorStop(1, '#0a0c10');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else if (bgId === 'neon' || bgId === 'neon-grid') {
    ctx.fillStyle = '#0a0714';
    ctx.fillRect(0, 0, W, H);
    const g1 = ctx.createRadialGradient(W * 0.22, H * 0.28, 0, W * 0.22, H * 0.28, s * 0.7);
    g1.addColorStop(0, 'rgba(255,0,150,.72)');
    g1.addColorStop(1, 'rgba(255,0,150,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);
    const g2 = ctx.createRadialGradient(W * 0.82, H * 0.7, 0, W * 0.82, H * 0.7, s * 0.72);
    g2.addColorStop(0, 'rgba(0,220,255,.66)');
    g2.addColorStop(1, 'rgba(0,220,255,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);
    if (bgId === 'neon-grid') {
      ctx.strokeStyle = 'rgba(0,255,235,.22)';
      ctx.lineWidth = Math.max(1, s / 900);
      const step = s / 22;
      for (let x = 0; x < W; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
    }
  } else if (bgId === 'court') {
    const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
    g.addColorStop(0, '#d9a25f');
    g.addColorStop(0.5, '#c1843f');
    g.addColorStop(1, '#8a5a28');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 나무결
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#5a3612';
    ctx.lineWidth = Math.max(1, s / 800);
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      const y = (i / 26) * H;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(W * 0.3, y + H * 0.02, W * 0.7, y - H * 0.02, W, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // 코트 라인
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = Math.max(2, s / 220);
    ctx.strokeRect(W * 0.08, H * 0.12, W * 0.84, H * 0.62);
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.74, Math.min(W, H) * 0.18, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.43, Math.min(W, H) * 0.12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W * 0.08, H * 0.74);
    ctx.lineTo(W * 0.92, H * 0.74);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#20242c';
    ctx.fillRect(0, 0, W, H);
  }
}

function cloneCanvas(src) {
  const c = makeCanvas(src.width, src.height);
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

export function blurCanvas(src, radiusPx) {
  const w = src.width;
  const h = src.height;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  try {
    ctx.filter = `blur(${Math.max(0.5, radiusPx)}px)`;
    // 가장자리 검게 번지는 문제 방지: 살짝 확대해 그리고 잘라내기
    const grow = Math.min(w, h) * 0.04 + radiusPx * 1.2;
    ctx.drawImage(src, -grow, -grow, w + grow * 2, h + grow * 2);
    ctx.filter = 'none';
    return out;
  } catch (e) {
    const f = Math.max(2, radiusPx / 2);
    const small = makeCanvas(Math.max(1, w / f), Math.max(1, h / f));
    const sctx = small.getContext('2d');
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(src, 0, 0, small.width, small.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, w, h);
    return out;
  }
}

/**
 * AI 효과를 적용한 결과 캔버스를 만듭니다.
 * mode: cutout | replace | blur | exposure
 */
export function composeAI(photo, ai, maskCanvas, exposureImg) {
  const W = photo.width;
  const H = photo.height;
  const out = makeCanvas(W, H);
  const ctx = out.getContext('2d');

  if (ai.mode === 'exposure') {
    ctx.drawImage(photo, 0, 0);
    if (exposureImg) {
      // cover-fit
      const ir = exposureImg.width / exposureImg.height;
      const cr = W / H;
      let dw = W, dh = H, dx = 0, dy = 0;
      if (ir > cr) {
        dh = H;
        dw = H * ir;
        dx = (W - dw) / 2;
      } else {
        dw = W;
        dh = W / ir;
        dy = (H - dh) / 2;
      }
      ctx.save();
      ctx.globalAlpha = ai.opacity == null ? 0.6 : ai.opacity;
      ctx.globalCompositeOperation = ai.blend || 'screen';
      ctx.drawImage(exposureImg, dx, dy, dw, dh);
      ctx.restore();
      // 살짝 대비로 이중노출다운 느낌
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(0,0,0,.18)');
      g.addColorStop(0.5, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,.2)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    return out;
  }

  const person = cloneCanvas(photo);
  const pctx = person.getContext('2d');
  pctx.globalCompositeOperation = 'destination-in';
  const mask = maskCanvas || null;
  if (mask) pctx.drawImage(mask, 0, 0, W, H);
  pctx.globalCompositeOperation = 'source-over';

  if (ai.mode === 'cutout') {
    ctx.drawImage(person, 0, 0);
    return out;
  }

  if (ai.mode === 'blur') {
    const radius = Math.max(2, (ai.blur || 14) * (Math.max(W, H) / 1000));
    const bg = blurCanvas(photo, radius);
    ctx.drawImage(bg, 0, 0);
    // 인물 뒤 살짝 그림자
    if (mask) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.filter = `blur(${Math.max(2, radius * 0.35)}px)`;
      ctx.drawImage(mask, W * 0.004, H * 0.008, W, H);
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(person, 0, 0);
    return out;
  }

  // replace
  if (ai.bgImage) {
    const ir = ai.bgImage.width / ai.bgImage.height;
    const cr = W / H;
    let dw = W, dh = H, dx = 0, dy = 0;
    if (ir > cr) {
      dh = H;
      dw = H * ir;
      dx = (W - dw) / 2;
    } else {
      dw = W;
      dh = W / ir;
      dy = (H - dh) / 2;
    }
    ctx.drawImage(ai.bgImage, dx, dy, dw, dh);
  } else {
    drawBackground(ctx, W, H, ai.bgId || 'studio-white');
  }
  if (mask) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.filter = `blur(${Math.max(3, Math.max(W, H) * 0.012)}px)`;
    ctx.drawImage(mask, W * 0.006, H * 0.01, W, H);
    ctx.restore();
  }
  ctx.drawImage(person, 0, 0);
  return out;
}
