/* =========================================================
   PHOTO FUN STUDIO — 세부 보정 (밝기·대비·채도·색온도·선명도)
   브라우저 픽셀 연산만 사용합니다. 외부 API 호출 없음.
   ========================================================= */

export const ADJUST_SPEC = [
  { key: 'brightness', label: '밝기', min: -100, max: 100, def: 0 },
  { key: 'contrast', label: '대비', min: -100, max: 100, def: 0 },
  { key: 'saturation', label: '채도', min: -100, max: 100, def: 0 },
  { key: 'temperature', label: '색온도', min: -100, max: 100, def: 0 },
  { key: 'sharpness', label: '선명도', min: 0, max: 100, def: 0 },
];

export const ADJUST_PRESETS = [
  { id: 'reset', label: '기본', values: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, sharpness: 0 } },
  { id: 'warm', label: '따뜻하게', values: { brightness: 4, contrast: 6, saturation: 8, temperature: 24, sharpness: 10 } },
  { id: 'cool', label: '차갑게', values: { brightness: 2, contrast: 10, saturation: -6, temperature: -26, sharpness: 12 } },
  { id: 'pop', label: '생생하게', values: { brightness: 6, contrast: 22, saturation: 26, temperature: 6, sharpness: 24 } },
  { id: 'soft', label: '부드럽게', values: { brightness: 8, contrast: -10, saturation: -8, temperature: 6, sharpness: 0 } },
];

export function defaultAdjust() {
  const o = {};
  for (const s of ADJUST_SPEC) o[s.key] = s.def;
  return o;
}

export function hasAdjust(adj) {
  if (!adj) return false;
  return ADJUST_SPEC.some((s) => Math.abs((adj[s.key] || 0) - s.def) > 0.4);
}

/** 캔버스에 보정을 제자리 적용하고 같은 캔버스를 돌려줍니다. */
export function applyAdjustments(canvas, adj) {
  if (!hasAdjust(adj)) return canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width;
  const H = canvas.height;
  const img = ctx.getImageData(0, 0, W, H);
  adjustPixels(img.data, W, H, adj);
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function adjustPixels(d, w, h, adj) {
  const b = (adj.brightness || 0) / 100;
  const c = (adj.contrast || 0) / 100;
  const s = (adj.saturation || 0) / 100;
  const t = (adj.temperature || 0) / 100;
  const sharp = (adj.sharpness || 0) / 100;

  // 밝기 + 대비는 LUT 한 장으로 처리
  const lut = new Uint8ClampedArray(256);
  const amount = c * 140;
  const cf = (259 * (amount + 255)) / (255 * (259 - amount));
  for (let i = 0; i < 256; i++) {
    let v = i + b * 88;
    v = cf * (v - 128) + 128;
    lut[i] = v;
  }

  if (b || c) {
    for (let i = 0; i < d.length; i += 4) {
      d[i] = lut[d[i]];
      d[i + 1] = lut[d[i + 1]];
      d[i + 2] = lut[d[i + 2]];
    }
  }

  if (s) {
    const k = 1 + s;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], bl = d[i + 2];
      const gray = 0.299 * r + 0.587 * g + 0.114 * bl;
      d[i] = gray + (r - gray) * k;
      d[i + 1] = gray + (g - gray) * k;
      d[i + 2] = gray + (bl - gray) * k;
    }
  }

  if (t) {
    const rShift = t * 34;
    const bShift = t * 34;
    const gShift = t * 8;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = d[i] + rShift;
      d[i + 1] = d[i + 1] + gShift;
      d[i + 2] = d[i + 2] - bShift;
    }
  }

  if (sharp > 0.01) sharpen(d, w, h, sharp * 1.15);
}

/** 3x3 블러와의 차이를 더하는 언샤프 마스크. */
function sharpen(d, w, h, amount) {
  const n = w * h;
  const src = new Uint8ClampedArray(d);
  for (let y = 0; y < h; y++) {
    const y0 = y > 0 ? y - 1 : 0;
    const y1 = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const x0 = x > 0 ? x - 1 : 0;
      const x1 = x < w - 1 ? x + 1 : w - 1;
      const i = (y * w + x) * 4;
      const a = (y0 * w + x0) * 4, b = (y0 * w + x) * 4, c = (y0 * w + x1) * 4;
      const e = (y * w + x0) * 4, f = (y * w + x1) * 4;
      const g = (y1 * w + x0) * 4, hh = (y1 * w + x) * 4, k = (y1 * w + x1) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const blur =
          (src[a + ch] + src[c + ch] + src[g + ch] + src[k + ch] +
            2 * (src[b + ch] + src[e + ch] + src[f + ch] + src[hh + ch]) +
            4 * src[i + ch]) / 16;
        const v = src[i + ch] + (src[i + ch] - blur) * amount;
        d[i + ch] = v;
      }
    }
  }
  void n;
}
