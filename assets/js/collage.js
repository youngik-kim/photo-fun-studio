/* =========================================================
   PHOTO FUN STUDIO — 2~4컷 콜라주 / 인생네컷 프레임
   ========================================================= */

export const COLLAGE_LAYOUTS = {
  2: [
    { id: 'v2', label: '위·아래' },
    { id: 'h2', label: '좌·우' },
  ],
  3: [
    { id: 'strip3', label: '세로 3컷' },
    { id: 'h3', label: '가로 3컷' },
  ],
  4: [
    { id: 'strip4', label: '세로 4컷' },
    { id: 'grid4', label: '2×2' },
  ],
};

export const COLLAGE_FRAMES = [
  { id: 'life4cut', label: '인생네컷' },
  { id: 'white', label: '화이트' },
  { id: 'dark', label: '다크' },
  { id: 'none', label: '프레임 없음' },
];

const FONT_KO = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function layoutOf(layout) {
  switch (layout) {
    case 'h2': return { cols: 2, rows: 1 };
    case 'strip3': return { cols: 1, rows: 3 };
    case 'h3': return { cols: 3, rows: 1 };
    case 'strip4': return { cols: 1, rows: 4 };
    case 'grid4': return { cols: 2, rows: 2 };
    case 'v2':
    default: return { cols: 1, rows: 2 };
  }
}

/** 레이아웃 치수(단위 = 셀 폭 1000). */
export function collageMetrics(opts) {
  const { cols, rows } = layoutOf(opts.layout || 'strip4');
  const frame = opts.frame || 'life4cut';
  const cellW = 1000;
  const landscapeCell = opts.layout === 'v2' || opts.layout === 'strip3' || opts.layout === 'strip4';
  const cellH = Math.round(cellW * (landscapeCell ? 0.75 : 4 / 3));
  const gap = Math.round((opts.gap == null ? 3 : opts.gap) / 100 * cellW);
  const pad = frame === 'none' ? 0 : Math.round(cellW * 0.055);
  const headerH = frame === 'life4cut' ? Math.round(cellH * 0.1) : 0;
  const footerH =
    frame === 'life4cut' ? Math.round(cellH * 0.12) : frame === 'none' ? 0 : Math.round(cellH * 0.07);
  const W = cols * cellW + (cols - 1) * gap + pad * 2;
  const H = headerH + rows * cellH + (rows - 1) * gap + footerH + pad * 2;
  return { cols, rows, cellW, cellH, gap, pad, headerH, footerH, W, H, frame };
}

export function collageAspect(opts) {
  const m = collageMetrics(opts);
  return m.W / m.H;
}

function drawCover(ctx, img, x, y, w, h, zoom = 1, fy = 0.5) {
  const iw = img.width || img.naturalWidth;
  const ih = img.height || img.naturalHeight;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) * fy;
  ctx.drawImage(img, dx, dy, dw, dh);
}

const ZOOMS = [1, 1.14, 1.06, 1.2, 1.09, 1.02];

/**
 * 콜라주 캔버스를 만듭니다.
 * @param {object} o {photos, layout, frame, gap, caption, date, maxPx, applyStyle}
 */
export function drawCollage(o) {
  const m = collageMetrics(o);
  const scale = Math.max(1, o.maxPx) / Math.max(m.W, m.H);
  const W = Math.max(1, Math.round(m.W * scale));
  const H = Math.max(1, Math.round(m.H * scale));

  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const frame = m.frame;
  if (frame !== 'none') {
    ctx.fillStyle = frame === 'dark' ? '#111419' : '#fbfaf6';
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.clearRect(0, 0, W, H);
  }

  const photos = (o.photos || []).filter(Boolean);
  const cellWpx = m.cellW * scale;
  const cellHpx = m.cellH * scale;
  const gapPx = m.gap * scale;
  const padPx = m.pad * scale;
  const headerPx = m.headerH * scale;

  // 같은 사진을 여러 컷에 쓸 때를 대비해 스타일 적용본을 한 번만 캐시
  const cache = new Map();

  let idx = 0;
  for (let r = 0; r < m.rows; r++) {
    for (let c = 0; c < m.cols; c++) {
      const x = padPx + c * (cellWpx + gapPx);
      const y = padPx + headerPx + r * (cellHpx + gapPx);
      const photo = photos.length ? photos[idx % photos.length] : null;
      const pi = photos.length ? idx % photos.length : -1;

      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, cellWpx, cellHpx);
      ctx.clip();
      ctx.fillStyle = '#1a1d23';
      ctx.fillRect(x, y, cellWpx, cellHpx);
      if (photo) {
        const zoom = photos.length >= (m.cols * m.rows) ? 1 : ZOOMS[idx % ZOOMS.length];
        const fy = photos.length >= m.cols * m.rows ? 0.5 : [0.42, 0.56, 0.5, 0.62][idx % 4];
        if (o.applyStyle && o.styleId && o.styleId !== 'none') {
          let styled = cache.get(pi);
          if (!styled) {
            const tmp = makeCanvas(cellWpx, cellHpx);
            const tctx = tmp.getContext('2d', { willReadFrequently: true });
            drawCover(tctx, photo, 0, 0, cellWpx, cellHpx, zoom, fy);
            styled = o.applyStyle(tmp) || tmp;
            cache.set(pi, styled);
          }
          ctx.drawImage(styled, x, y, cellWpx, cellHpx);
        } else {
          drawCover(ctx, photo, x, y, cellWpx, cellHpx, zoom, fy);
        }
      }
      ctx.restore();
      idx += 1;
    }
  }

  // 프레임 텍스트
  if (frame === 'life4cut') {
    const dark = false;
    const brandSize = Math.round(Math.min(cellWpx, cellHpx) * 0.032);
    ctx.fillStyle = dark ? '#0b0d10' : '#111419';
    ctx.font = `900 ${brandSize}px ${FONT_KO}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const padL = padPx * 1.1;
    ctx.fillText('PHOTO FUN STUDIO', padL, padPx + headerPx * 0.55);

    const dotR = brandSize * 0.42;
    ctx.fillStyle = '#ff5a3c';
    ctx.beginPath();
    ctx.arc(W - padL - dotR, padPx + headerPx * 0.55, dotR, 0, Math.PI * 2);
    ctx.fill();

    const dateStr = o.date || '';
    const cap = o.caption || '';
    const footY = H - padPx - m.footerH * scale * 0.5;
    ctx.textBaseline = 'middle';
    if (dateStr) {
      ctx.textAlign = 'left';
      ctx.font = `800 ${Math.round(brandSize * 1.05)}px ${FONT_KO}`;
      ctx.fillStyle = '#111419';
      ctx.fillText(dateStr, padL, footY);
    }
    if (cap) {
      ctx.textAlign = 'right';
      ctx.font = `600 ${Math.round(brandSize * 0.92)}px ${FONT_KO}`;
      ctx.fillStyle = 'rgba(17,20,25,.66)';
      ctx.fillText(cap, W - padL, footY);
    }
  } else if (frame !== 'none') {
    const isDark = frame === 'dark';
    const size = Math.round(Math.min(cellWpx, cellHpx) * 0.028);
    const footY = H - padPx - (m.footerH * scale) * 0.5;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `800 ${size}px ${FONT_KO}`;
    ctx.fillStyle = isDark ? '#e9edf3' : '#111419';
    if (o.caption) ctx.fillText(o.caption, padPx * 1.2, footY);
    if (o.date) {
      ctx.textAlign = 'right';
      ctx.font = `600 ${Math.round(size * 0.92)}px ${FONT_KO}`;
      ctx.fillStyle = isDark ? 'rgba(233,237,243,.7)' : 'rgba(17,20,25,.62)';
      ctx.fillText(o.date, W - padPx * 1.2, footY);
    }
  }

  return canvas;
}
