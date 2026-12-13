/* =========================================================
   PHOTO FUN STUDIO — 이미지 처리 엔진
   모든 변환은 브라우저(HTML5 Canvas) 픽셀 연산으로만 수행합니다.
   외부 API 호출, 서버 전송, 파일 저장이 전혀 없습니다.
   ========================================================= */

export const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const mix = (a, b, t) => a + (b - a) * t;

/* ---------- 기본 유틸 ---------- */

export function grayFrom(data, n) {
  const g = new Float32Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    g[i] = 0.299 * data[q] + 0.587 * data[q + 1] + 0.114 * data[q + 2];
  }
  return g;
}

/** 결정적 노이즈(0~1). 미리보기와 저장본이 같은 질감이 되도록 좌표 기반. */
export function noise01(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function boxH(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const base = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[base + (x < 0 ? 0 : x >= w ? w - 1 : x)];
    for (let x = 0; x < w; x++) {
      dst[base + x] = sum * inv;
      const add = base + (x + r + 1 >= w ? w - 1 : x + r + 1);
      const sub = base + (x - r < 0 ? 0 : x - r);
      sum += src[add] - src[sub];
    }
  }
}

function boxV(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += src[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const add = (y + r + 1 >= h ? h - 1 : y + r + 1) * w + x;
      const sub = (y - r < 0 ? 0 : y - r) * w + x;
      sum += src[add] - src[sub];
    }
  }
}

/** 박스 블러 3회 = 가우시안 근사. radius ≈ sigma(px). */
export function blur(src, w, h, radius, passes = 3) {
  const r = Math.round(radius);
  if (r < 1) return Float32Array.from(src);
  let a = Float32Array.from(src);
  const b = new Float32Array(src.length);
  for (let i = 0; i < passes; i++) {
    boxH(a, b, w, h, r);
    boxV(b, a, w, h, r);
  }
  return a;
}

/** 소벨 엣지 강도(0~255). */
export function sobel(g, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = y > 0 ? y - 1 : 0;
    const y1 = y < h - 1 ? y + 1 : h - 1;
    const row0 = y0 * w, row1 = y * w, row2 = y1 * w;
    for (let x = 0; x < w; x++) {
      const x0 = x > 0 ? x - 1 : 0;
      const x1 = x < w - 1 ? x + 1 : w - 1;
      const tl = g[row0 + x0], tc = g[row0 + x], tr = g[row0 + x1];
      const ml = g[row1 + x0], mr = g[row1 + x1];
      const bl = g[row2 + x0], bc = g[row2 + x], br = g[row2 + x1];
      const gx = tr + 2 * mr + br - tl - 2 * ml - bl;
      const gy = bl + 2 * bc + br - tl - 2 * tc - tr;
      out[row1 + x] = Math.min(255, (Math.abs(gx) + Math.abs(gy)) * 0.32);
    }
  }
  return out;
}

/* ---------- ① 흑백 스케치 ---------- */

/**
 * 연필 스케치: 윤곽선 + 국소 명암 + 옅은 음영으로 종이에 그린 데생 느낌.
 * p: { strength, line, contrast }
 * s: 해상도 스케일(긴 변/1000)
 */
export function pencilFilter(img, p, s) {
  const w = img.width, h = img.height, n = w * h, d = img.data;
  const g = grayFrom(d, n);
  const line = p.line ?? 45;
  const contrast = p.contrast ?? 50;

  const sigma = Math.max(0.4, 3.6 - line * 0.032) * s;
  const inv = new Float32Array(n);
  for (let i = 0; i < n; i++) inv[i] = 255 - g[i];
  const bInv = blur(inv, w, h, sigma);
  const sm = blur(g, w, h, Math.max(0.8, 0.9 * s));
  const edge = blur(sobel(sm, w, h), w, h, Math.max(0.4, 0.5 * s));

  const edgeFloor = Math.max(8, 22 - line * 0.09);
  const edgeBoost = 0.45 + line * 0.012;
  const toneMax = 70 + contrast * 0.6;
  const tonePow = 2.3 - contrast * 0.006;

  const a = (p.strength ?? 100) / 100;
  const ia = 1 - a;
  const out = new ImageData(w, h);
  const o = out.data;

  for (let i = 0, q = 0; i < n; i++, q += 4) {
    // 컬러 닷지: 국소 밝기차가 연필 획처럼 남는다
    const dodge = (sm[i] * 255) / (256 - bInv[i]);
    const stroke = clamp255(255 - dodge) * 1.2;
    const tone = Math.pow((255 - sm[i]) / 255, tonePow) * toneMax;
    const lineDark = Math.max(0, edge[i] - edgeFloor) * edgeBoost;

    const dark = clamp255(Math.max(stroke, tone, lineDark) * (0.75 + contrast / 125));
    const v = 255 - dark;
    if (a > 0.995) {
      o[q] = o[q + 1] = o[q + 2] = v;
    } else {
      o[q] = v * a + d[q] * ia;
      o[q + 1] = v * a + d[q + 1] * ia;
      o[q + 2] = v * a + d[q + 2] * ia;
    }
    o[q + 3] = 255;
  }
  return out;
}

/**
 * 펜화·만화 잉크: 또렷한 외곽선 + 진한 부분은 솔리드 블랙.
 */
export function inkFilter(img, p, s) {
  const w = img.width, h = img.height, n = w * h, d = img.data;
  const g = grayFrom(d, n);
  const smooth = blur(g, w, h, Math.max(0.9, 1.15 * s));
  const local = blur(smooth, w, h, Math.max(2, 9 * s));
  const edge = blur(sobel(smooth, w, h), w, h, Math.max(0.5, 0.45 * s));

  const line = p.line ?? 50;
  const contrast = p.contrast ?? 55;
  const th = 12;
  const gain = 3.4;
  const edgeFloor = Math.max(8, 26 - line * 0.13);
  const edgeBoost = 0.7 + line * 0.012;
  const toneMax = 150 + contrast * 1.0;
  const tonePow = 1.32 - contrast * 0.0012;
  const blackPoint = 40 + contrast * 0.45;

  const out = new ImageData(w, h);
  const o = out.data;
  const a = (p.strength ?? 100) / 100;
  const ia = 1 - a;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x, q = i * 4;
      const sv = smooth[i];

      let ink = (local[i] - sv - th) * gain;
      ink = Math.max(ink, Math.pow((255 - sv) / 255, tonePow) * toneMax);
      if (sv < blackPoint) ink = Math.max(ink, 244);
      ink = Math.max(ink, Math.max(0, edge[i] - edgeFloor) * edgeBoost);
      ink = clamp255(ink);

      const r = 251 - ink;
      const gg = 249 - ink;
      const b = 242 - ink * 0.97;
      if (a > 0.995) {
        o[q] = r; o[q + 1] = gg; o[q + 2] = b;
      } else {
        o[q] = r * a + d[q] * ia;
        o[q + 1] = gg * a + d[q + 1] * ia;
        o[q + 2] = b * a + d[q + 2] * ia;
      }
      o[q + 3] = 255;
    }
  }
  return out;
}

/**
 * 목탄·빈티지 스케치: 번진 연필 베이스 + 크림색 종이 + 그레인 + 비네트.
 */
export function charcoalFilter(img, p, s) {
  const strength = p.strength ?? 100;
  const base = pencilFilter(
    img,
    {
      strength: 100,
      line: 40 + (p.line ?? 50) * 0.6,
      contrast: (p.contrast ?? 50) * 0.95 + 6,
    },
    s * 1.35
  );
  const w = base.width, h = base.height, n = w * h, d = base.data, src = img.data;
  const out = new ImageData(w, h);
  const o = out.data;
  const a = strength / 100, ia = 1 - a;
  const grainAmt = 16 + (60 - (p.contrast ?? 50)) * 0.3;
  const inkC = [42, 36, 30];
  const paperC = [244, 235, 216];

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x, q = i * 4;
      const t = d[q] / 255;
      let r = mix(inkC[0], paperC[0], t);
      let gg = mix(inkC[1], paperC[1], t);
      let b = mix(inkC[2], paperC[2], t);

      const grain = (noise01(x, y) - 0.5) * grainAmt;
      r += grain; gg += grain; b += grain * 0.8;

      const vx = x / w - 0.5, vy = y / h - 0.5;
      const vig = 1 - (vx * vx + vy * vy) * 0.95;
      r *= vig; gg *= vig; b *= vig;

      if (a > 0.995) {
        o[q] = r; o[q + 1] = gg; o[q + 2] = b;
      } else {
        o[q] = r * a + src[q] * ia;
        o[q + 1] = gg * a + src[q + 1] * ia;
        o[q + 2] = b * a + src[q + 2] * ia;
      }
      o[q + 3] = 255;
    }
  }
  return out;
}

/* ---------- ② 애니메이션 톤 ---------- */

/**
 * 셀 셰이딩: 스무딩 → 휘도 밴드 양자화 → 채도 부스트 → 외곽선 잉크 합성.
 */
export function celFilter(img, p, s, opts = {}) {
  const w = img.width, h = img.height, n = w * h, d = img.data;
  const rC = new Float32Array(n), gC = new Float32Array(n), bC = new Float32Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    rC[i] = d[q]; gC[i] = d[q + 1]; bC[i] = d[q + 2];
  }
  const rad = Math.max(1, (opts.smooth ?? 2.2) * s);
  const sr = blur(rC, w, h, rad);
  const sg = blur(gC, w, h, rad);
  const sb = blur(bC, w, h, rad);

  const Y = new Float32Array(n);
  for (let i = 0; i < n; i++) Y[i] = 0.299 * sr[i] + 0.587 * sg[i] + 0.114 * sb[i];
  const edge = sobel(Y, w, h);

  const levels = Math.max(3, Math.min(9, Math.round(p.levels ?? 5)));
  const step = 255 / (levels - 1);
  const lineAmt = (p.line ?? 45) / 100;
  const th = (opts.threshold ?? 34) - lineAmt * 20;
  const edgeGain = (opts.edgeGain ?? 2.4) + lineAmt * 2.4;
  const sat = opts.sat ?? 1.24;
  const inkR = opts.inkR ?? 26, inkG = opts.inkG ?? 21, inkB = opts.inkB ?? 18;

  const a = (p.strength ?? 100) / 100, ia = 1 - a;
  const out = new ImageData(w, h);
  const o = out.data;

  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const y0 = Y[i];
    let yq = Math.round(y0 / step) * step;
    // 암부가 새까맣게 뭉개지지 않도록 밝기 압축
    yq = clamp255(10 + yq * 0.9);
    let ratio = (yq + 10) / (y0 + 10);
    if (ratio < 0.82) ratio = 0.82;
    else if (ratio > 1.4) ratio = 1.4;

    let r = sr[i] * ratio, g = sg[i] * ratio, b = sb[i] * ratio;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lum + (r - lum) * sat;
    g = lum + (g - lum) * sat;
    b = lum + (b - lum) * sat;

    const linePx = clamp255((edge[i] - th) * edgeGain) / 255;
    const inkA = linePx * 0.92;
    r = r * (1 - inkA) + inkR * inkA;
    g = g * (1 - inkA) + inkG * inkA;
    b = b * (1 - inkA) + inkB * inkA;

    if (a > 0.995) {
      o[q] = r; o[q + 1] = g; o[q + 2] = b;
    } else {
      o[q] = r * a + d[q] * ia;
      o[q + 1] = g * a + d[q + 1] * ia;
      o[q + 2] = b * a + d[q + 2] * ia;
    }
    o[q + 3] = 255;
  }
  return out;
}

/**
 * 90년대 스포츠 애니 톤: 셀 셰이딩 + 따뜻한 필름 그레이드 + 할레이션 + 그레인 + 비네트.
 */
export function retroFilter(img, p, s) {
  const strength = p.strength ?? 100;
  const base = celFilter(
    img,
    {
      strength: 100,
      levels: Math.max(4, Math.round(p.levels ?? 5) - 1),
      line: Math.min(100, (p.line ?? 50) + 26),
    },
    s,
    { sat: 1.32, smooth: 2.4, threshold: 56, edgeGain: 2.4, inkR: 34, inkG: 24, inkB: 18 }
  );

  const w = base.width, h = base.height, n = w * h;
  const bd = base.data, sd = img.data;
  const hi = new Float32Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const y = 0.299 * bd[q] + 0.587 * bd[q + 1] + 0.114 * bd[q + 2];
    hi[i] = y > 198 ? ((y - 198) / 57) * 255 : 0;
  }
  const hal = blur(hi, w, h, Math.max(2, 14 * s));
  const out = new ImageData(w, h);
  const o = out.data;
  const a = strength / 100, ia = 1 - a;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x, q = i * 4;
      let r = bd[q] * 1.075 + 7;
      let g = bd[q + 1] * 1.012 + 2;
      let b = bd[q + 2] * 0.885 - 2;

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const shadow = Math.max(0, (125 - lum) / 125);
      r += shadow * 20; g += shadow * 9; b += shadow * 1;

      const hv = Math.min(1, hal[i] / 255) * 0.62;
      r += (255 - r) * hv * 0.95;
      g += (232 - g) * hv * 0.8;
      b += (188 - b) * hv * 0.55;

      const grain = (noise01(x, y) - 0.5) * 17;
      r += grain; g += grain * 0.92; b += grain * 0.7;

      const vx = x / w - 0.5, vy = y / h - 0.5;
      const vig = 1 - (vx * vx + vy * vy) * 0.72;
      r *= vig; g *= vig; b *= vig;

      if (a > 0.995) {
        o[q] = r; o[q + 1] = g; o[q + 2] = b;
      } else {
        o[q] = r * a + sd[q] * ia;
        o[q + 1] = g * a + sd[q + 1] * ia;
        o[q + 2] = b * a + sd[q + 2] * ia;
      }
      o[q + 3] = 255;
    }
  }
  return out;
}

/* ---------- ③ 합성·프레임 ---------- */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function rgbToHue(r, g, b, max, min, delta) {
  if (delta === 0) return 0;
  let h;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

/**
 * 컬러 팝: 선택한 색상만 남기고 나머지는 흑백.
 * p: { strength, hue, range }
 */
export function colorPopFilter(img, p, s) {
  const w = img.width, h = img.height, n = w * h, d = img.data;
  const target = p.hue ?? 14;
  const range = p.range ?? 34;
  const a = (p.strength ?? 100) / 100, ia = 1 - a;
  const out = new ImageData(w, h);
  const o = out.data;

  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const r = d[q] / 255, g = d[q + 1] / 255, b = d[q + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;

    let gray = 0.299 * r + 0.587 * g + 0.114 * b;
    gray = clamp255((gray - 0.5) * 1.12 * 255 + 128) / 255;

    let keep = 0;
    if (delta > 0.05) {
      const hue = rgbToHue(r, g, b, max, min, delta);
      let dist = Math.abs(hue - target);
      if (dist > 180) dist = 360 - dist;
      const soft = range * 0.55;
      keep = 1 - clamp01((dist - range) / soft);
      keep *= clamp01(delta / 0.22);
    }

    let rr, gg, bb;
    if (keep > 0) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const boost = 1 + 0.55 * keep;
      rr = lum + (r - lum) * boost;
      gg = lum + (g - lum) * boost;
      bb = lum + (b - lum) * boost;
      const lift = 1 + 0.05 * keep;
      rr *= lift; gg *= lift; bb *= lift;
      rr = rr * keep + gray * (1 - keep);
      gg = gg * keep + gray * (1 - keep);
      bb = bb * keep + gray * (1 - keep);
    } else {
      rr = gg = bb = gray;
    }

    rr = clamp255(rr * 255);
    gg = clamp255(gg * 255);
    bb = clamp255(bb * 255);

    if (a > 0.995) {
      o[q] = rr; o[q + 1] = gg; o[q + 2] = bb;
    } else {
      o[q] = rr * a + d[q] * ia;
      o[q + 1] = gg * a + d[q + 1] * ia;
      o[q + 2] = bb * a + d[q + 2] * ia;
    }
    o[q + 3] = 255;
  }
  return out;
}

/**
 * 만화 컷용 흑백 톤: 하이콘트라스트 + 스크린톤(망점) + 굵은 외곽선.
 */
export function comicInkFilter(img, p, s) {
  const w = img.width, h = img.height, n = w * h, d = img.data;
  const g = grayFrom(d, n);
  const sm = blur(g, w, h, Math.max(0.8, 1.15 * s));
  const edge = blur(sobel(sm, w, h), w, h, Math.max(0.5, 0.5 * s));

  const contrast = p.contrast ?? 58;
  const toneMax = 175 + contrast * 1.1;
  const tonePow = 1.42 - contrast * 0.002;
  const blackPoint = 52 + contrast * 0.32;
  const out = new ImageData(w, h);
  const o = out.data;

  for (let i = 0, q = 0; i < n; i++, q += 4) {
    let ink = Math.pow((255 - sm[i]) / 255, tonePow) * toneMax;
    if (sm[i] < blackPoint) ink = Math.max(ink, 245);
    ink = Math.max(ink, Math.max(0, edge[i] - 26) * 1.35);
    ink = clamp255(ink);

    const val = 252 - ink;
    o[q] = val;
    o[q + 1] = val - (ink ? 0 : 3);
    o[q + 2] = val - (ink ? 0 : 10);
    o[q + 3] = 255;
  }
  return out;
}

/** 매거진 표지용 컬러 그레이드: 대비·채도·비네트. */
export function magazineGrade(img, p, s) {
  const w = img.width, h = img.height, n = w * h, d = img.data;
  const out = new ImageData(w, h);
  const o = out.data;
  const a = (p.strength ?? 100) / 100, ia = 1 - a;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x, q = i * 4;
      let r = d[q], g = d[q + 1], b = d[q + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = lum + (r - lum) * 1.16;
      g = lum + (g - lum) * 1.16;
      b = lum + (b - lum) * 1.16;
      r = (r - 128) * 1.07 + 128;
      g = (g - 128) * 1.07 + 128;
      b = (b - 128) * 1.07 + 128;
      const vx = x / w - 0.5, vy = y / h - 0.5;
      const vig = 1 - (vx * vx + vy * vy) * 0.62;
      r *= vig; g *= vig; b *= vig;
      if (a > 0.995) {
        o[q] = r; o[q + 1] = g; o[q + 2] = b;
      } else {
        o[q] = r * a + d[q] * ia;
        o[q + 1] = g * a + d[q + 1] * ia;
        o[q + 2] = b * a + d[q + 2] * ia;
      }
      o[q + 3] = 255;
    }
  }
  return out;
}

/** 폴라로이드용 빈티지 톤: 들뜬 암부 + 따뜻한 색 + 그레인 + 비네트. */
export function polaroidTone(img, p, s) {
  const w = img.width, h = img.height, n = w * h, d = img.data;
  const out = new ImageData(w, h);
  const o = out.data;
  const a = (p.strength ?? 100) / 100, ia = 1 - a;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x, q = i * 4;
      let r = d[q], g = d[q + 1], b = d[q + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = lum + (r - lum) * 0.8;
      g = lum + (g - lum) * 0.8;
      b = lum + (b - lum) * 0.72;
      r = (r - 128) * 0.88 + 128 + 14;
      g = (g - 128) * 0.88 + 128 + 8;
      b = (b - 128) * 0.88 + 128 + 1;
      r += 8; g += 6; b += 3;
      const grain = (noise01(x, y) - 0.5) * 12;
      r += grain; g += grain; b += grain * 0.9;
      const vx = x / w - 0.5, vy = y / h - 0.5;
      const vig = 1 - (vx * vx + vy * vy) * 0.7;
      r *= vig; g *= vig; b *= vig;
      if (a > 0.995) {
        o[q] = r; o[q + 1] = g; o[q + 2] = b;
      } else {
        o[q] = r * a + d[q] * ia;
        o[q + 1] = g * a + d[q + 1] * ia;
        o[q + 2] = b * a + d[q + 2] * ia;
      }
      o[q + 3] = 255;
    }
  }
  return out;
}
