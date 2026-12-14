/* =========================================================
   PHOTO FUN STUDIO — 텍스트 · 스티커 오버레이
   ========================================================= */

export const FONTS = [
  { id: 'sans', label: '고딕', css: 'system-ui, "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif', weight: 800 },
  { id: 'serif', label: '명조', css: '"Nanum Myeongjo", "Apple SD Gothic Neo", Georgia, serif', weight: 700 },
  { id: 'mono', label: '모노', css: 'ui-monospace, "D2Coding", "Courier New", monospace', weight: 700 },
  { id: 'impact', label: '임팩트', css: '"Arial Black", "Malgun Gothic", system-ui, sans-serif', weight: 900 },
];

export const TEXT_COLORS = [
  '#ffffff', '#12151a', '#ff5a3c', '#ffd166', '#4ade80',
  '#38bdf8', '#c084fc', '#fb7185', '#f97316', '#a3e635',
];

export const STICKERS = [
  '😂', '🔥', '🏀', '⭐', '❤️', '😎', '🎉', '💥',
  '👑', '🌈', '🍀', '✨', '😭', '😱', '🤣', '👏',
  '💪', '🏆', '🥇', '🎧', '📸', '🕶️', '💫', '🌟',
  '🏀', '🍔', '☕', '🎂', '🎈', '🫶', '🤙', '💯',
];

let uid = 0;
export function newId() {
  uid += 1;
  return `ov${Date.now().toString(36)}${uid}`;
}

export function fontOf(o) {
  const f = FONTS.find((x) => x.id === (o.font || 'sans')) || FONTS[0];
  return `${o.weight || f.weight} ${Math.max(4, o.size * 1000)}px ${f.css}`;
}

/** 텍스트/스티커 한 개를 그리고, 화면 선택 박스용 좌표를 돌려줍니다. */
function drawOne(ctx, W, H, o) {
  const cx = o.x * W;
  const cy = o.y * H;
  const rot = ((o.rot || 0) * Math.PI) / 180;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.globalAlpha = o.opacity == null ? 1 : o.opacity;

  let boxW = 0;
  let boxH = 0;

  if (o.type === 'sticker') {
    const size = Math.max(8, o.size * Math.min(W, H));
    ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(o.text || '⭐', 0, 0);
    boxW = size * 1.15;
    boxH = size * 1.15;
  } else {
    let size = Math.max(8, o.size * H);
    const setFont = (sz) => {
      ctx.font = `${o.weight || 800} ${sz}px ${(FONTS.find((f) => f.id === (o.font || 'sans')) || FONTS[0]).css}`;
    };
    setFont(size);
    const lines = String(o.text || '').split('\n');
    let maxW = 0;
    for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln).width);
    // 캔버스 밖으로 넘치지 않게 자동 축소
    const maxAllowed = W * 0.94;
    if (maxW > maxAllowed && maxW > 0) {
      size = Math.max(6, (size * maxAllowed) / maxW);
      setFont(size);
      maxW = 0;
      for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln).width);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lh = size * 1.22;
    const totalH = lh * lines.length;
    boxW = maxW;
    boxH = totalH;

    if (o.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,.55)';
      ctx.shadowBlur = size * 0.22;
      ctx.shadowOffsetY = size * 0.06;
    }
    const lineWidth = o.outline ? Math.max(1, size * (o.outline / 100) * 0.16) : 0;
    const startY = -totalH / 2 + lh / 2;
    lines.forEach((ln, i) => {
      const y = startY + i * lh;
      if (lineWidth > 0) {
        ctx.strokeStyle = o.outlineColor || '#12151a';
        ctx.lineWidth = lineWidth * 2;
        ctx.lineJoin = 'round';
        ctx.strokeText(ln, 0, y);
      }
      ctx.fillStyle = o.color || '#fff';
      ctx.fillText(ln, 0, y);
    });
  }
  ctx.restore();

  return { id: o.id, cx, cy, w: Math.max(boxW, 8), h: Math.max(boxH, 8), rot: o.rot || 0 };
}

export function drawOverlays(ctx, W, H, overlays) {
  const boxes = [];
  for (const o of overlays || []) {
    if (!o || o.hidden) continue;
    try {
      boxes.push(drawOne(ctx, W, H, o));
    } catch (e) {
      console.warn('overlay draw failed', e);
    }
  }
  return boxes;
}

/** 자르기·회전·반전 시 오버레이 좌표 변환. */
export function remapOverlays(overlays, fn, rotDelta = 0, sizeScale = 1) {
  return (overlays || []).map((o) => {
    const p = fn({ x: o.x, y: o.y });
    return {
      ...o,
      x: Math.min(1.05, Math.max(-0.05, p.x)),
      y: Math.min(1.05, Math.max(-0.05, p.y)),
      rot: (o.rot || 0) + rotDelta,
      size: o.size * sizeScale,
    };
  });
}
