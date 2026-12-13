/* =========================================================
   PHOTO FUN STUDIO — 프레임·합성 레이어
   캔버스 위에 말풍선·표지·폴라로이드 카드를 그립니다.
   ========================================================= */

import { comicInkFilter, magazineGrade, polaroidTone, grayFrom } from './filters.js';

const FONT_KO = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';
const FONT_SERIF = 'Georgia,"Times New Roman","Nanum Myeongjo",serif';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function wrapText(ctx, text, maxWidth, maxLines = 3) {
  const out = [];
  let line = '';
  for (const ch of String(text)) {
    if (ch === '\n') {
      out.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      out.push(line);
      line = ch === ' ' ? '' : ch;
      if (out.length >= maxLines) return out.slice(0, maxLines);
    } else {
      line = test;
    }
  }
  if (line) out.push(line);
  return out.slice(0, maxLines);
}

function font(size, weight = 800, family = FONT_KO) {
  return `${weight} ${Math.max(8, Math.round(size))}px ${family}`;
}

function fitFont(ctx, text, maxWidth, maxSize, weight = 900, family = FONT_KO) {
  let size = maxSize;
  ctx.font = font(size, weight, family);
  while (ctx.measureText(text).width > maxWidth && size > 10) {
    size -= Math.max(1, size * 0.04);
    ctx.font = font(size, weight, family);
  }
  return size;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawDots(ctx, W, H, s, color, gapFactor = 9) {
  const gap = Math.max(6, gapFactor * s);
  const radius = Math.max(0.7, gap * 0.1);
  ctx.save();
  ctx.fillStyle = color;
  for (let y = gap / 2; y < H; y += gap) {
    for (let x = gap / 2; x < W; x += gap) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFocusLines(ctx, W, H, s) {
  const cx = W / 2, cy = H / 2;
  const R = Math.hypot(W, H) * 0.5;
  const rnd = mulberry32(0x51a9d1);
  const count = Math.round(120 + 30 * Math.min(3, s));
  ctx.save();
  ctx.strokeStyle = '#14120e';
  ctx.lineCap = 'butt';
  for (let i = 0; i < count; i++) {
    const ang = rnd() * Math.PI * 2;
    const inner = R * (0.10 + rnd() * 0.30);
    const outer = R * (0.52 + rnd() * 0.06);
    const wdt = (0.5 + rnd() * rnd() * 9) * s;
    ctx.globalAlpha = 0.5 + rnd() * 0.5;
    ctx.lineWidth = wdt;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
    ctx.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
    ctx.stroke();
  }
  ctx.restore();
}

function blendWith(src, other, alpha) {
  if (alpha >= 0.995) return src;
  const a = alpha, ia = 1 - a;
  for (let i = 0; i < src.data.length; i += 4) {
    src.data[i] = src.data[i] * a + other.data[i] * ia;
    src.data[i + 1] = src.data[i + 1] * a + other.data[i + 1] * ia;
    src.data[i + 2] = src.data[i + 2] * a + other.data[i + 2] * ia;
  }
  return src;
}

/* ---------- 만화 한 컷 ---------- */

export function drawPanel(ctx, W, H, photo, p, texts) {
  const s = Math.max(W, H) / 1000;
  const A = W / H;

  // 1) 종이 배경 + 톤 도트 + 집중선
  ctx.fillStyle = '#f4efe1';
  ctx.fillRect(0, 0, W, H);
  drawDots(ctx, W, H, s, 'rgba(20,18,14,0.10)', 8);
  drawFocusLines(ctx, W, H, s);

  // 2) 사진 패널 (원본 비율 유지, 크롭 없음)
  let ph = H * 0.70;
  let pw = ph * A;
  const maxW = W * 0.90;
  if (pw > maxW) {
    pw = maxW;
    ph = pw / A;
  }
  const px = (W - pw) / 2;
  const py = H * 0.05;

  const rectCanvas = makeCanvas(pw, ph);
  const rctx = rectCanvas.getContext('2d', { willReadFrequently: true });
  rctx.imageSmoothingQuality = 'high';
  rctx.drawImage(photo, 0, 0, rectCanvas.width, rectCanvas.height);
  const orig = rctx.getImageData(0, 0, rectCanvas.width, rectCanvas.height);
  const inked = comicInkFilter(orig, p, s);
  rctx.putImageData(blendWith(inked, orig, (p.strength ?? 100) / 100), 0, 0);

  // 3) 흰 매트 + 검정 테두리
  const mat = Math.max(2, 7 * s);
  ctx.save();
  ctx.fillStyle = 'rgba(251,248,240,0.96)';
  ctx.fillRect(px - mat, py - mat, pw + mat * 2, ph + mat * 2);
  ctx.drawImage(rectCanvas, px, py, pw, ph);
  ctx.strokeStyle = '#14120e';
  ctx.lineWidth = Math.max(1.5, 3.2 * s);
  ctx.strokeRect(px - mat, py - mat, pw + mat * 2, ph + mat * 2);
  ctx.restore();

  // 4) 말풍선
  drawBubble(ctx, W, H, px, py + ph, pw, texts.bubble || '끝내주는 한 컷!', s);
}

function drawBubble(ctx, W, H, px, photoBottom, pw, text, s) {
  const top = photoBottom + Math.max(10, 12 * s);
  const avail = H - top - Math.max(10, 10 * s);
  const bw = Math.min(W * 0.84, pw * 0.98);
  let bh = Math.min(avail, Math.max(56 * s, 82 * s));
  if (bh < 34) bh = Math.max(30, avail);
  const bx = (W - bw) / 2;
  const by = top + Math.max(0, (avail - bh) / 2);

  let fs = Math.min(bh * 0.36, W * 0.045);
  ctx.font = font(fs, 800);
  let lines = wrapText(ctx, text, bw * 0.84, 2);
  if (!lines.length) lines = [' '];

  ctx.save();
  // 말풍선 본체
  ctx.fillStyle = '#fffdf7';
  ctx.strokeStyle = '#14120e';
  ctx.lineWidth = Math.max(1.6, 3 * s);
  roundRect(ctx, bx, by, bw, bh, Math.min(bh * 0.45, 30 * s));
  ctx.fill();
  ctx.stroke();

  // 꼬리
  const tailX = px + pw / 2;
  const tailW = Math.min(bw * 0.16, 46 * s);
  ctx.beginPath();
  ctx.moveTo(tailX - tailW / 2, by + 1);
  ctx.lineTo(tailX, by - Math.min(28 * s, (top - photoBottom) * 0.85));
  ctx.lineTo(tailX + tailW / 2, by + 1);
  ctx.closePath();
  ctx.fillStyle = '#fffdf7';
  ctx.fill();
  ctx.stroke();

  // 꼬리 안쪽 선 가리기
  ctx.beginPath();
  ctx.moveTo(tailX - tailW / 2 + 2, by + 1.5);
  ctx.lineTo(tailX + tailW / 2 - 2, by + 1.5);
  ctx.strokeStyle = '#fffdf7';
  ctx.lineWidth = Math.max(1.6, 3 * s);
  ctx.stroke();

  // 텍스트
  ctx.fillStyle = '#14120e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineH = fs * 1.22;
  const totalH = lineH * lines.length;
  lines.forEach((ln, i) => {
    let size = fs;
    ctx.font = font(size, 800);
    while (ctx.measureText(ln).width > bw * 0.86 && size > 8) {
      size -= 1;
      ctx.font = font(size, 800);
    }
    ctx.fillText(ln, W / 2, by + bh / 2 - totalH / 2 + lineH * (i + 0.5));
  });
  ctx.restore();
}

/* ---------- 매거진 표지 ---------- */

export function drawMagazine(ctx, W, H, photo, p, texts) {
  const s = Math.max(W, H) / 1000;
  const base = makeCanvas(W, H);
  const bctx = base.getContext('2d', { willReadFrequently: true });
  bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(photo, 0, 0, W, H);
  const id = bctx.getImageData(0, 0, W, H);
  bctx.putImageData(magazineGrade(id, p, s), 0, 0);
  ctx.drawImage(base, 0, 0);

  const title = (texts.title || 'PHOTO FUN').trim() || 'PHOTO FUN';
  const sub = (texts.sub || '').trim();
  const m = Math.round(Math.min(W, H) * 0.055);

  // 상·하단 가독성 그라데이션
  const gTop = ctx.createLinearGradient(0, 0, 0, H * 0.46);
  gTop.addColorStop(0, 'rgba(10,9,7,0.62)');
  gTop.addColorStop(1, 'rgba(10,9,7,0)');
  ctx.fillStyle = gTop;
  ctx.fillRect(0, 0, W, H * 0.46);

  const gBot = ctx.createLinearGradient(0, H * 0.66, 0, H);
  gBot.addColorStop(0, 'rgba(10,9,7,0)');
  gBot.addColorStop(1, 'rgba(10,9,7,0.66)');
  ctx.fillStyle = gBot;
  ctx.fillRect(0, H * 0.66, W, H * 0.34);

  // 흰 프레임
  ctx.save();
  ctx.strokeStyle = 'rgba(255,253,247,0.9)';
  ctx.lineWidth = Math.max(1.5, 2.4 * s);
  ctx.strokeRect(m * 0.42, m * 0.42, W - m * 0.84, H - m * 0.84);
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // 키커
  const kicker = 'THE PHOTO MAGAZINE  ·  SPECIAL ISSUE';
  const ks = Math.max(9, Math.min(W, H) * 0.016);
  const kickerY = m * 1.1;
  ctx.font = font(ks, 800);
  ctx.fillStyle = 'rgba(255,253,247,0.92)';
  ctx.letterSpacing = `${Math.round(ks * 0.2)}px`;
  ctx.fillText(kicker, m * 0.9, kickerY);
  ctx.letterSpacing = '0px';

  // 마스트헤드
  const maxTitleW = W - m * 1.8;
  const ts = fitFont(ctx, title, maxTitleW, Math.min(W * 0.2, H * 0.17), 900);
  ctx.font = font(ts, 900);
  const titleBase = kickerY + ts * 0.92;
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 14 * s;
  ctx.shadowOffsetY = 2 * s;
  ctx.lineWidth = Math.max(1, ts * 0.035);
  ctx.strokeStyle = 'rgba(12,10,8,0.35)';
  ctx.strokeText(title, m * 0.9, titleBase);
  ctx.fillStyle = '#fffdf7';
  ctx.fillText(title, m * 0.9, titleBase);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // 부제 바
  let barY = titleBase + ts * 0.22;
  if (sub) {
    const barH = Math.max(30, Math.min(W, H) * 0.062);
    const barW = Math.min(W - m * 1.4, Math.max(W * 0.55, ctx.measureText(sub).width * 0.8));
    ctx.fillStyle = '#e8452c';
    ctx.fillRect(m * 0.9, barY, barW, barH);
    ctx.fillStyle = '#fffdf7';
    let ss = barH * 0.44;
    ctx.font = font(ss, 800);
    while (ctx.measureText(sub).width > barW * 0.9 && ss > 8) {
      ss -= 1;
      ctx.font = font(ss, 800);
    }
    ctx.textBaseline = 'middle';
    ctx.fillText(sub, m * 0.9 + barH * 0.42, barY + barH / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    barY += barH;
  }

  // 왼쪽 세로 캡션
  const now = new Date();
  const dateStr = `${now.getFullYear()}. ${String(now.getMonth() + 1).padStart(2, '0')}`;
  const small = Math.max(9, Math.min(W, H) * 0.021);
  ctx.font = font(small, 800);
  ctx.fillStyle = 'rgba(255,253,247,0.92)';
  ctx.fillText(dateStr, m, H - m * 1.9);

  ctx.font = font(small * 0.86, 700);
  ctx.fillStyle = 'rgba(255,253,247,0.8)';
  ctx.fillText('VOL. 01  ·  MADE IN BROWSER', m, H - m * 1.9 + small * 1.35);

  // 바코드
  const bcW = Math.min(W * 0.17, 130 * s);
  const bcH = bcW * 0.46;
  const bcX = W - m - bcW;
  const bcY = H - m * 1.9 - bcH;
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(bcX, bcY, bcW, bcH);
  const rnd = mulberry32(20261214);
  let bx = bcX + bcW * 0.08;
  const limit = bcX + bcW * 0.92;
  while (bx < limit) {
    const bw = (0.7 + rnd() * 1.9) * s;
    if (rnd() > 0.35) {
      ctx.fillStyle = '#14120e';
      ctx.fillRect(bx, bcY + bcH * 0.12, Math.min(bw, limit - bx), bcH * 0.62);
    }
    bx += bw + (0.5 + rnd() * 1.6) * s;
  }
  ctx.fillStyle = '#14120e';
  ctx.font = font(bcH * 0.2, 700, FONT_SERIF);
  ctx.textAlign = 'center';
  ctx.fillText('12·14', bcX + bcW / 2, bcY + bcH * 0.92);
  ctx.restore();
}

/* ---------- 폴라로이드 ---------- */

export function drawPolaroid(ctx, W, H, photo, p, texts) {
  const s = Math.max(W, H) / 1000;
  const A = W / H;

  // 배경: 따뜻한 스튜디오 종이
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#d9d2c4');
  bg.addColorStop(0.5, '#e7e1d4');
  bg.addColorStop(1, '#cfc7b8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  drawDots(ctx, W, H, s, 'rgba(80,70,55,0.05)', 14);

  // 카드 크기 (사진 비율 유지, 크롭 없음)
  const kmax = (0.9 * H) / (H + 0.19 * W);
  const k = Math.min(0.9, kmax);
  const innerW = k * W;
  const innerH = k * H;
  const pad = innerW * 0.045;
  const bottomPad = innerW * 0.16;
  const cardW = innerW + pad * 2;
  const cardH = innerH + pad + bottomPad;
  const cardX = (W - cardW) / 2;
  const cardY = (H - cardH) / 2;

  // 그림자
  ctx.save();
  ctx.shadowColor = 'rgba(45,35,22,0.38)';
  ctx.shadowBlur = 34 * s;
  ctx.shadowOffsetY = 12 * s;
  ctx.fillStyle = '#fbf9f2';
  roundRect(ctx, cardX, cardY, cardW, cardH, Math.max(2, 2.4 * s));
  ctx.fill();
  ctx.restore();

  // 카드 미세 테두리
  ctx.strokeStyle = 'rgba(120,105,80,0.22)';
  ctx.lineWidth = Math.max(1, 1.2 * s);
  roundRect(ctx, cardX, cardY, cardW, cardH, Math.max(2, 2.4 * s));
  ctx.stroke();

  // 사진 (빈티지 톤)
  const photoCanvas = makeCanvas(innerW, innerH);
  const pctx = photoCanvas.getContext('2d', { willReadFrequently: true });
  pctx.imageSmoothingQuality = 'high';
  pctx.drawImage(photo, 0, 0, photoCanvas.width, photoCanvas.height);
  const id = pctx.getImageData(0, 0, photoCanvas.width, photoCanvas.height);
  pctx.putImageData(polaroidTone(id, p, s), 0, 0);

  const photoX = cardX + pad;
  const photoY = cardY + pad;
  ctx.drawImage(photoCanvas, photoX, photoY, innerW, innerH);
  ctx.strokeStyle = 'rgba(0,0,0,0.10)';
  ctx.lineWidth = Math.max(1, 1.4 * s);
  ctx.strokeRect(photoX, photoY, innerW, innerH);

  // 캡션
  const capY = photoY + innerH;
  const capArea = bottomPad;
  const cap = (texts.caption || '').trim();
  const dateStr = (texts.date || '').trim();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#2b2419';
  if (cap) {
    let fs = Math.min(capArea * 0.42, innerW * 0.075);
    ctx.font = `italic ${Math.round(fs)}px ${FONT_SERIF}`;
    let lines = wrapText(ctx, cap, innerW * 0.86, 2);
    const lh = fs * 1.16;
    const startY = capY + capArea * (dateStr ? 0.40 : 0.5);
    lines.forEach((ln, i) => {
      let size = fs;
      ctx.font = `italic ${Math.round(size)}px ${FONT_SERIF}`;
      while (ctx.measureText(ln).width > innerW * 0.88 && size > 9) {
        size -= 1;
        ctx.font = `italic ${Math.round(size)}px ${FONT_SERIF}`;
      }
      ctx.fillText(ln, cardX + cardW / 2, startY + (i - (lines.length - 1) / 2) * lh);
    });
  }
  if (dateStr) {
    const ds = Math.min(capArea * 0.26, innerW * 0.045);
    ctx.font = font(ds, 700, FONT_SERIF);
    ctx.fillStyle = 'rgba(70,58,42,0.66)';
    ctx.fillText(dateStr, cardX + cardW / 2, capY + capArea * (cap ? 0.76 : 0.52));
  }
  ctx.restore();

  // 마스킹 테이프 2장
  drawTape(ctx, cardX + cardW * 0.1, cardY + cardH * 0.01, cardW * 0.26, Math.max(9, 20 * s), -0.32);
  drawTape(ctx, cardX + cardW * 0.66, cardY + cardH * 0.006, cardW * 0.24, Math.max(9, 20 * s), 0.3);
}

function drawTape(ctx, x, y, w, h, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(247,241,222,0.72)';
  ctx.fillRect(0, -h / 2, w, h);
  ctx.strokeStyle = 'rgba(190,180,155,0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0, -h / 2, w, h);
  ctx.restore();
}

/* grayFrom 재노출(프레임 쪽에서 필요할 때 사용) */
export { grayFrom };
