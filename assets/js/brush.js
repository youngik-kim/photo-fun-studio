/* =========================================================
   PHOTO FUN STUDIO — 모자이크 · 부분 블러 브러시
   그린 자국(stroke)은 비율 좌표로 저장해 미리보기와 저장본에서
   같은 위치에 다시 그려집니다.
   ========================================================= */

const canvasFilterOK = (() => {
  try {
    const c = document.createElement('canvas').getContext('2d');
    if (!c) return false;
    c.filter = 'blur(2px)';
    return c.filter === 'blur(2px)';
  } catch (e) {
    return false;
  }
})();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function newStroke(mode, size, strength) {
  return { mode, size, strength, points: [] };
}

/** 브러시 지름(px) — size는 화면 짧은 변 기준 비율. */
export function strokeRadius(stroke, W, H) {
  return Math.max(2, stroke.size * Math.min(W, H));
}

function strokeBounds(stroke, W, H) {
  const r = strokeRadius(stroke, W, H);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of stroke.points) {
    const x = p.x * W, y = p.y * H;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const pad = r + 2;
  return {
    x: Math.max(0, Math.floor(minX - pad)),
    y: Math.max(0, Math.floor(minY - pad)),
    w: Math.min(W, Math.ceil(maxX + pad)) - Math.max(0, Math.floor(minX - pad)),
    h: Math.min(H, Math.ceil(maxY + pad)) - Math.max(0, Math.floor(minY - pad)),
    r,
  };
}

function paintMask(ctx, stroke, W, H, boxX, boxY) {
  const pts = stroke.points;
  if (!pts.length) return;
  const r = strokeRadius(stroke, W, H);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = r * 2;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x * W - boxX, pts[0].y * H - boxY, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x * W - boxX, pts[0].y * H - boxY);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * W - boxX, pts[i].y * H - boxY);
  ctx.stroke();
}

function mosaicOf(region, strength) {
  const w = region.width;
  const h = region.height;
  const block = Math.max(3, Math.round((6 + (strength / 100) * 26) * Math.min(1, Math.max(w, h) / 320)));
  const small = makeCanvas(Math.max(1, Math.round(w / block)), Math.max(1, Math.round(h / block)));
  const sctx = small.getContext('2d');
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(region, 0, 0, small.width, small.height);
  const out = makeCanvas(w, h);
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(small, 0, 0, w, h);
  return out;
}

function blurOf(region, radius) {
  const w = region.width;
  const h = region.height;
  if (canvasFilterOK) {
    const out = makeCanvas(w, h);
    const ctx = out.getContext('2d');
    ctx.filter = `blur(${radius.toFixed(1)}px)`;
    ctx.drawImage(region, 0, 0);
    ctx.filter = 'none';
    return out;
  }
  // 폴백: 축소 후 부드럽게 확대(양선형) → 흐림 근사
  const f = Math.max(2, radius * 1.6);
  const small = makeCanvas(Math.max(1, w / f), Math.max(1, h / f));
  const sctx = small.getContext('2d');
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(region, 0, 0, small.width, small.height);
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, w, h);
  return out;
}

/** 자국 하나를 캔버스에 적용합니다. */
export function applyStroke(canvas, stroke) {
  if (!stroke.points.length) return;
  const W = canvas.width;
  const H = canvas.height;
  const box = strokeBounds(stroke, W, H);
  if (box.w < 1 || box.h < 1) return;

  const region = makeCanvas(box.w, box.h);
  const rctx = region.getContext('2d');
  rctx.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);

  const effect =
    stroke.mode === 'blur'
      ? blurOf(region, Math.max(1.2, box.r * (0.12 + stroke.strength / 240)))
      : mosaicOf(region, stroke.strength);

  const mask = makeCanvas(box.w, box.h);
  const mctx = mask.getContext('2d');
  paintMask(mctx, stroke, W, H, box.x, box.y);

  const ectx = effect.getContext('2d');
  ectx.globalCompositeOperation = 'destination-in';
  ectx.drawImage(mask, 0, 0);
  ectx.globalCompositeOperation = 'source-over';

  const ctx = canvas.getContext('2d');
  ctx.drawImage(effect, box.x, box.y);
}

export function applyStrokes(canvas, strokes) {
  for (const s of strokes || []) applyStroke(canvas, s);
}

/** 자르기·회전 시 좌표를 새 기준으로 옮깁니다. */
export function remapStrokes(strokes, fn) {
  return (strokes || [])
    .map((s) => ({ ...s, points: s.points.map((p) => fn({ ...p })) }))
    .filter((s) => s.points.some((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1));
}
