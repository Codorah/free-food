/**
 * Poster studio: ready-made templates drawn on a canvas from the event's own
 * words (title, day, place), a colour palette and an optional photo. The result
 * is a 1200 × 675 JPEG used as the event's poster, like a photo.
 */

export const POSTER_W = 1200;
export const POSTER_H = 675;

export interface Palette {
  id: string;
  name: string;
  /** Big surfaces and buttons. */
  main: string;
  /** Light companion: chips, highlights. */
  soft: string;
  /** Very dark shade: text on light, shadows. */
  deep: string;
}

export const PALETTES: Palette[] = [
  { id: 'orange', name: 'Orange', main: '#c2410c', soft: '#ffc785', deep: '#3b1200' },
  { id: 'vert', name: 'Vert', main: '#15803d', soft: '#bef264', deep: '#052e16' },
  { id: 'bleu', name: 'Bleu', main: '#1d4ed8', soft: '#7dd3fc', deep: '#0b1b44' },
  { id: 'violet', name: 'Violet', main: '#7e22ce', soft: '#f9a8d4', deep: '#2e0a4a' },
  { id: 'rouge', name: 'Rouge', main: '#be123c', soft: '#fde047', deep: '#3f0414' },
  { id: 'nuit', name: 'Noir et or', main: '#1f1f1f', soft: '#fbbf24', deep: '#000000' },
];

/** The day, cut in pieces for the big date blocks: « SAM. », « 26 », « DÉC. », « 18h30 ». */
export interface PosterDate {
  weekday: string;
  day: string;
  month: string;
  time: string;
}

export interface PosterInput {
  title: string;
  /** « Sam. 26 déc. · 18h30 » */
  when: string;
  place: string;
  /** Category, top left: « Event tech », « Fête »… */
  tag: string;
  /** Short promise in a sticker: « Repas offert », « Entrée libre »… */
  badge: string;
  date?: PosterDate | null;
  photo?: (CanvasImageSource & { width: number; height: number }) | null;
}

export interface Template {
  id: string;
  name: string;
  /** Looks best with a photo (still works without). */
  wantsPhoto: boolean;
  draw: (ctx: CanvasRenderingContext2D, p: PosterInput, c: Palette) => void;
}

const HEAD = 'Fredoka, "Instrument Sans", system-ui, sans-serif';
const TEXT = '"Instrument Sans", system-ui, sans-serif';
const WHITE = '#ffffff';

/** « 2026-12-26 » + « 18:30 » → the pieces of a date block. */
export function posterDate(date: string, time: string | null): PosterDate {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, (m || 1) - 1, d || 1);
  const up = (s: string) => s.toLocaleUpperCase('fr-FR');
  return {
    weekday: up(day.toLocaleDateString('fr-FR', { weekday: 'short' })),
    day: String(day.getDate()),
    month: up(day.toLocaleDateString('fr-FR', { month: 'short' })),
    time: (time || '12:00').slice(0, 5).replace(':', 'h'),
  };
}

/* ---------- Text ---------- */

/** Splits `text` into at most `maxLines` lines of at most `maxWidth`, shrinking the font from `size` down to `min`. */
export function fitLines(
  measure: (text: string, size: number) => number,
  text: string,
  maxWidth: number,
  maxLines: number,
  size: number,
  min: number,
): { lines: string[]; size: number } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  for (let s = size; s >= min; s -= 2) {
    const lines: string[] = [];
    let line = '';
    let fits = true;
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (measure(next, s) <= maxWidth) line = next;
      else {
        if (line) lines.push(line);
        line = w;
        if (measure(w, s) > maxWidth) fits = false;
      }
    }
    if (line) lines.push(line);
    if (fits && lines.length <= maxLines) return { lines, size: s };
  }
  // Still too long at the smallest size: cut and end with « … ».
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (measure(next, min) <= maxWidth) line = next;
    else {
      lines.push(line || w);
      line = line ? w : '';
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  const last = lines.length - 1;
  if (last >= 0 && lines.join(' ').length < text.trim().length) {
    let l = lines[last];
    while (l.length > 1 && measure(`${l}…`, min) > maxWidth) l = l.slice(0, -1);
    lines[last] = `${l.trimEnd()}…`;
  }
  return { lines: lines.slice(0, maxLines), size: min };
}

interface BlockOpts {
  x: number;
  y: number;
  maxWidth: number;
  maxLines: number;
  size: number;
  min: number;
  family?: string;
  weight?: number;
  color: string;
  align?: CanvasTextAlign;
  lineHeight?: number;
  /** A soft shadow under light text on photos. */
  shadow?: boolean;
}

/** Measures without drawing: the lines and the height a title will take. */
function measureBlock(ctx: CanvasRenderingContext2D, text: string, o: Omit<BlockOpts, 'x' | 'y' | 'color'>) {
  const family = o.family ?? HEAD;
  const weight = o.weight ?? 600;
  const measure = (t: string, s: number) => {
    ctx.font = `${weight} ${s}px ${family}`;
    return ctx.measureText(t).width;
  };
  const fit = fitLines(measure, text, o.maxWidth, o.maxLines, o.size, o.min);
  const lh = fit.size * (o.lineHeight ?? 1.06);
  return { ...fit, lh, height: fit.lines.length ? fit.size + (fit.lines.length - 1) * lh : 0 };
}

/** Draws a title from its top edge `y`; returns the height used. */
function textBlock(ctx: CanvasRenderingContext2D, text: string, o: BlockOpts): number {
  const m = measureBlock(ctx, text, o);
  ctx.save();
  ctx.font = `${o.weight ?? 600} ${m.size}px ${o.family ?? HEAD}`;
  ctx.fillStyle = o.color;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  if (o.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
  }
  // The cap height is about 0.78 of the size: the first line's top sits on `y`.
  m.lines.forEach((l, i) => ctx.fillText(l, o.x, o.y + m.size * 0.8 + i * m.lh));
  ctx.restore();
  return m.height;
}

/** One line, shortened with « … » when it does not fit. Returns its width. */
function oneLine(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, font: string, color: string, align: CanvasTextAlign = 'left'): number {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  let t = text;
  while (t.length > 1 && ctx.measureText(t).width > maxWidth) t = t.slice(0, -2) + '…';
  ctx.fillText(t, x, y);
  return ctx.measureText(t).width;
}

/* ---------- Shapes and icons ---------- */

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A pill with text; returns its width. */
function chip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, bg: string, fg: string, size = 28, align: 'left' | 'right' | 'center' = 'left'): number {
  ctx.font = `700 ${size}px ${TEXT}`;
  const w = ctx.measureText(text).width + size * 1.3;
  const h = size * 1.75;
  const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  rounded(ctx, left, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + w / 2, y + h / 2 + 1);
  return w;
}

function calendarIcon(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.11;
  ctx.lineJoin = 'round';
  rounded(ctx, x, y + s * 0.12, s, s * 0.88, s * 0.16);
  ctx.stroke();
  ctx.fillRect(x, y + s * 0.12, s, s * 0.26);
  ctx.lineCap = 'round';
  for (const dx of [0.28, 0.72]) {
    ctx.beginPath();
    ctx.moveTo(x + s * dx, y);
    ctx.lineTo(x + s * dx, y + s * 0.24);
    ctx.stroke();
  }
  for (const [dx, dy] of [
    [0.3, 0.6],
    [0.5, 0.6],
    [0.7, 0.6],
    [0.3, 0.8],
    [0.5, 0.8],
  ]) {
    ctx.beginPath();
    ctx.arc(x + s * dx, y + s * dy, s * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function pinIcon(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, hole: string) {
  ctx.save();
  const cx = x + s / 2;
  const r = s * 0.36;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, y + r + s * 0.02, r, Math.PI * 0.85, Math.PI * 0.15);
  ctx.lineTo(cx, y + s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.arc(cx, y + r + s * 0.02, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** « Le plat commun »: a dish with two spoons, the app's mark. */
function brandMark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.1;
  ctx.beginPath();
  ctx.ellipse(x + s / 2, y + s * 0.68, s * 0.46, s * 0.22, 0, 0, Math.PI);
  ctx.closePath();
  ctx.fill();
  for (const [x1, x2] of [
    [0.3, 0.42],
    [0.7, 0.58],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x + s * x1, y + s * 0.08);
    ctx.lineTo(x + s * x2, y + s * 0.58);
    ctx.stroke();
  }
  ctx.restore();
}

/** Icon + text on one line. Returns the y of the next line. */
function infoRow(ctx: CanvasRenderingContext2D, kind: 'date' | 'place', text: string, x: number, y: number, maxWidth: number, size: number, color: string, iconColor: string, hole = WHITE, align: 'left' | 'center' = 'left'): number {
  const icon = size * 0.95;
  const gap = size * 0.45;
  ctx.font = `600 ${size}px ${TEXT}`;
  let t = text;
  while (t.length > 1 && ctx.measureText(t).width > maxWidth - icon - gap) t = t.slice(0, -2) + '…';
  const total = icon + gap + ctx.measureText(t).width;
  const left = align === 'center' ? x - total / 2 : x;
  if (kind === 'date') calendarIcon(ctx, left, y - icon * 0.86, icon, iconColor);
  else pinIcon(ctx, left, y - icon * 0.9, icon, iconColor, hole);
  oneLine(ctx, t, left + icon + gap, y, maxWidth, `600 ${size}px ${TEXT}`, color);
  return y + size * 1.55;
}

/** A tilted round sticker with jagged edges: « Repas offert ». */
function sticker(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, r: number, bg: string, fg: string, angle = -0.2) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = bg;
  ctx.beginPath();
  const points = 18;
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 ? r * 0.9 : r;
    const a = (i / (points * 2)) * Math.PI * 2;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = fg;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  const m = measureBlock(ctx, text.toLocaleUpperCase('fr-FR'), { maxWidth: r * 1.3, maxLines: 3, size: r * 0.36, min: r * 0.18, family: TEXT, weight: 800, lineHeight: 1 });
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${m.size}px ${TEXT}`;
  const top = -m.height / 2;
  m.lines.forEach((l, i) => ctx.fillText(l, 0, top + m.size * 0.8 + i * m.lh));
  ctx.restore();
}

/** Big date card: weekday, day number, month, time. */
function dateBlock(ctx: CanvasRenderingContext2D, d: PosterDate | null | undefined, x: number, y: number, w: number, bg: string, fg: string, accent: string, accentText = WHITE) {
  const h = w * 1.18;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  rounded(ctx, x, y, w, h, w * 0.14);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();
  // Coloured top strip like a tear-off calendar.
  ctx.save();
  rounded(ctx, x, y, w, h, w * 0.14);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, w, h * 0.24);
  ctx.restore();
  const cx = x + w / 2;
  oneLine(ctx, d?.weekday ?? 'BIENTÔT', cx, y + h * 0.18, w * 0.9, `700 ${w * 0.15}px ${TEXT}`, accentText, 'center');
  oneLine(ctx, d?.day ?? '—', cx, y + h * 0.66, w * 0.9, `600 ${w * 0.44}px ${HEAD}`, fg, 'center');
  oneLine(ctx, d?.month ?? '', cx, y + h * 0.82, w * 0.9, `700 ${w * 0.15}px ${TEXT}`, fg, 'center');
  if (d?.time) oneLine(ctx, d.time, cx, y + h * 0.95, w * 0.9, `700 ${w * 0.12}px ${TEXT}`, accent, 'center');
}

/** Draws the image to fill the box, cropped in the middle (like CSS object-fit: cover). */
function cover(ctx: CanvasRenderingContext2D, img: PosterInput['photo'], x: number, y: number, w: number, h: number) {
  if (!img) return;
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/** Small repeatable randomness, so a poster looks the same every time it is drawn. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const seedOf = (s: string) => [...s].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** Without a photo: a lively gradient with big shapes, never an empty box. */
function placeholder(ctx: CanvasRenderingContext2D, c: Palette, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, c.main);
  g.addColorStop(1, c.deep);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = c.soft;
  for (const [cx, cy, r] of [
    [0.15, 0.2, 0.32],
    [0.9, 0.85, 0.42],
    [0.7, 0.12, 0.14],
  ]) {
    ctx.beginPath();
    ctx.arc(x + cx * w, y + cy * h, r * Math.max(w, h), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Diagonal stripes in a box, for energy behind a panel. */
function stripes(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, gap = 34, width = 12) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  for (let i = -h; i < w + h; i += gap) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + h, y);
    ctx.stroke();
  }
  ctx.restore();
}

function signature(ctx: CanvasRenderingContext2D, color: string, align: 'left' | 'right' = 'right', y = POSTER_H - 30) {
  ctx.font = `700 22px ${TEXT}`;
  const label = 'Mivadounuu';
  const w = ctx.measureText(label).width + 34;
  const left = align === 'right' ? POSTER_W - 44 - w : 44;
  brandMark(ctx, left, y - 22, 26, color);
  oneLine(ctx, label, left + 34, y, 300, `700 22px ${TEXT}`, color);
}

/* ---------- Templates ---------- */

export const TEMPLATES: Template[] = [
  {
    id: 'photo',
    name: 'Grande photo',
    wantsPhoto: true,
    draw(ctx, p, c) {
      if (p.photo) cover(ctx, p.photo, 0, 0, POSTER_W, POSTER_H);
      else placeholder(ctx, c, 0, 0, POSTER_W, POSTER_H);
      const side = ctx.createLinearGradient(0, 0, POSTER_W * 0.75, 0);
      side.addColorStop(0, `${c.deep}e6`);
      side.addColorStop(1, `${c.deep}00`);
      ctx.fillStyle = side;
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);
      const bottom = ctx.createLinearGradient(0, POSTER_H * 0.45, 0, POSTER_H);
      bottom.addColorStop(0, 'rgba(0,0,0,0)');
      bottom.addColorStop(1, `${c.deep}cc`);
      ctx.fillStyle = bottom;
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);
      // Accent bar on the left edge.
      ctx.fillStyle = c.soft;
      ctx.fillRect(0, 0, 14, POSTER_H);
      chip(ctx, p.tag, 56, 48, c.soft, c.deep);
      dateBlock(ctx, p.date, POSTER_W - 48 - 170, 44, 170, WHITE, c.deep, c.main);
      const m = measureBlock(ctx, p.title, { maxWidth: 760, maxLines: 3, size: 96, min: 54 });
      const titleTop = POSTER_H - 170 - m.height;
      textBlock(ctx, p.title, { x: 56, y: titleTop, maxWidth: 760, maxLines: 3, size: 96, min: 54, color: WHITE, shadow: true });
      let y = titleTop + m.height + 62;
      y = infoRow(ctx, 'date', p.when, 56, y, 760, 32, WHITE, c.soft, c.deep);
      infoRow(ctx, 'place', p.place, 56, y, 760, 32, WHITE, c.soft, c.deep);
      sticker(ctx, p.badge, POSTER_W - 140, POSTER_H - 150, 96, c.soft, c.deep, -0.25);
      signature(ctx, 'rgba(255,255,255,0.85)', 'right', 300);
    },
  },
  {
    id: 'bandeau',
    name: 'Bandeau',
    wantsPhoto: true,
    draw(ctx, p, c) {
      if (p.photo) cover(ctx, p.photo, 0, 0, POSTER_W * 0.6, POSTER_H);
      else placeholder(ctx, c, 0, 0, POSTER_W * 0.6, POSTER_H);
      // Slanted colour panel, with a bright edge.
      const a = POSTER_W * 0.5;
      const b = POSTER_W * 0.42;
      ctx.fillStyle = c.soft;
      ctx.beginPath();
      ctx.moveTo(a - 22, 0);
      ctx.lineTo(POSTER_W, 0);
      ctx.lineTo(POSTER_W, POSTER_H);
      ctx.lineTo(b - 22, POSTER_H);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c.main;
      ctx.beginPath();
      ctx.moveTo(a, 0);
      ctx.lineTo(POSTER_W, 0);
      ctx.lineTo(POSTER_W, POSTER_H);
      ctx.lineTo(b, POSTER_H);
      ctx.closePath();
      ctx.fill();
      stripes(ctx, POSTER_W - 200, 0, 200, 90, 'rgba(255,255,255,0.12)', 26, 8);
      const x = a + 30;
      const w = POSTER_W - x - 48;
      // Tag, title and details centred in the panel's height.
      const m = measureBlock(ctx, p.title, { maxWidth: w, maxLines: 4, size: 76, min: 42 });
      const top = Math.max(120, (POSTER_H - (88 + m.height + 66 + 50)) / 2 - 30);
      chip(ctx, p.tag, x, top - 88, c.soft, c.deep, 26);
      const used = textBlock(ctx, p.title, { x, y: top, maxWidth: w, maxLines: 4, size: 76, min: 42, color: WHITE });
      let y = top + used + 66;
      y = infoRow(ctx, 'date', p.when, x - 10, y, w + 10, 30, WHITE, c.soft, c.main);
      infoRow(ctx, 'place', p.place, x - 20, y, w + 20, 30, 'rgba(255,255,255,0.92)', c.soft, c.main);
      sticker(ctx, p.badge, b + 10, POSTER_H - 120, 88, c.soft, c.deep, -0.2);
      signature(ctx, 'rgba(255,255,255,0.75)', 'right');
    },
  },
  {
    id: 'date',
    name: 'Date en grand',
    wantsPhoto: false,
    draw(ctx, p, c) {
      const colW = 400;
      // Left column: the date, huge.
      ctx.fillStyle = c.main;
      ctx.fillRect(0, 0, colW, POSTER_H);
      stripes(ctx, 0, 0, colW, POSTER_H, 'rgba(255,255,255,0.06)', 40, 14);
      const d = p.date;
      oneLine(ctx, d?.weekday ?? 'BIENTÔT', colW / 2, 150, colW - 40, `700 46px ${TEXT}`, c.soft, 'center');
      oneLine(ctx, d?.day ?? '', colW / 2, 395, colW - 20, `600 270px ${HEAD}`, WHITE, 'center');
      oneLine(ctx, d?.month ?? '', colW / 2, 470, colW - 40, `700 58px ${TEXT}`, c.soft, 'center');
      if (d?.time) chip(ctx, d.time, colW / 2, 520, WHITE, c.main, 34, 'center');
      // Right: photo or colour, the title on top.
      const x = colW;
      const w = POSTER_W - colW;
      if (p.photo) {
        cover(ctx, p.photo, x, 0, w, POSTER_H);
        const g = ctx.createLinearGradient(0, 0, 0, POSTER_H);
        g.addColorStop(0, `${c.deep}33`);
        g.addColorStop(1, `${c.deep}f0`);
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, w, POSTER_H);
      } else {
        ctx.fillStyle = c.soft;
        ctx.fillRect(x, 0, w, POSTER_H);
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = WHITE;
        ctx.beginPath();
        ctx.arc(POSTER_W - 60, 80, 220, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      const ink = p.photo ? WHITE : c.deep;
      chip(ctx, p.tag, x + 56, 56, p.photo ? c.soft : c.main, p.photo ? c.deep : WHITE, 26);
      const m = measureBlock(ctx, p.title, { maxWidth: w - 112, maxLines: 3, size: 88, min: 48 });
      const top = POSTER_H - 190 - m.height;
      textBlock(ctx, p.title, { x: x + 56, y: top, maxWidth: w - 112, maxLines: 3, size: 88, min: 48, color: ink, shadow: Boolean(p.photo) });
      infoRow(ctx, 'place', p.place, x + 56, top + m.height + 64, w - 112, 32, ink, p.photo ? c.soft : c.main, p.photo ? c.deep : c.soft);
      chip(ctx, p.badge, x + 56, POSTER_H - 92, c.main, WHITE, 26);
      signature(ctx, p.photo ? 'rgba(255,255,255,0.8)' : `${c.deep}bb`, 'right');
    },
  },
  {
    id: 'fete',
    name: 'Fête',
    wantsPhoto: false,
    draw(ctx, p, c) {
      const g = ctx.createRadialGradient(POSTER_W / 2, POSTER_H * 0.55, 60, POSTER_W / 2, POSTER_H * 0.55, POSTER_W * 0.75);
      g.addColorStop(0, c.main);
      g.addColorStop(1, c.deep);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);
      if (p.photo) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        cover(ctx, p.photo, 0, 0, POSTER_W, POSTER_H);
        ctx.restore();
      }
      const rnd = seeded(seedOf(p.title));
      // Confetti.
      const colors = [c.soft, WHITE, c.main, '#ffd166'];
      for (let i = 0; i < 70; i++) {
        ctx.save();
        ctx.translate(rnd() * POSTER_W, 110 + rnd() * (POSTER_H - 110));
        ctx.rotate(rnd() * Math.PI);
        ctx.globalAlpha = 0.55 + rnd() * 0.4;
        ctx.fillStyle = colors[i % colors.length];
        if (i % 3 === 0) {
          ctx.beginPath();
          ctx.arc(0, 0, 5 + rnd() * 5, 0, Math.PI * 2);
          ctx.fill();
        } else ctx.fillRect(-9, -4, 18, 8);
        ctx.restore();
      }
      // Two garlands of little flags.
      for (const [y0, sag, offset] of [
        [-10, 70, 0],
        [-30, 120, 40],
      ]) {
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-20, y0);
        ctx.quadraticCurveTo(POSTER_W / 2, y0 + sag * 2, POSTER_W + 20, y0);
        ctx.stroke();
        for (let i = 0; i < 16; i++) {
          const t = (i + 0.5 + offset / 100) / 16;
          const x = -20 + t * (POSTER_W + 40);
          const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (y0 + sag * 2) + t * t * y0;
          ctx.fillStyle = [c.soft, WHITE, '#ffd166', c.main][(i + offset) % 4];
          ctx.beginPath();
          ctx.moveTo(x - 22, y);
          ctx.lineTo(x + 22, y);
          ctx.lineTo(x, y + 44);
          ctx.closePath();
          ctx.fill();
        }
      }
      chip(ctx, p.tag, POSTER_W / 2, 190, c.soft, c.deep, 28, 'center');
      const used = textBlock(ctx, p.title, { x: POSTER_W / 2, y: 270, maxWidth: 1000, maxLines: 2, size: 110, min: 58, color: WHITE, align: 'center', shadow: true });
      let y = 270 + used + 70;
      y = infoRow(ctx, 'date', p.when, POSTER_W / 2, y, 900, 36, WHITE, c.soft, c.deep, 'center');
      infoRow(ctx, 'place', p.place, POSTER_W / 2, y, 900, 32, 'rgba(255,255,255,0.9)', c.soft, c.deep, 'center');
      sticker(ctx, p.badge, 150, POSTER_H - 130, 92, c.soft, c.deep, -0.3);
      signature(ctx, 'rgba(255,255,255,0.75)', 'right');
    },
  },
  {
    id: 'uni',
    name: 'Couleur',
    wantsPhoto: false,
    draw(ctx, p, c) {
      ctx.fillStyle = c.main;
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);
      // A wide bright band across, for movement.
      ctx.save();
      ctx.translate(POSTER_W / 2, POSTER_H / 2);
      ctx.rotate(-0.22);
      ctx.fillStyle = `${c.soft}38`;
      ctx.fillRect(-POSTER_W, 40, POSTER_W * 2, 150);
      ctx.fillStyle = `${c.deep}40`;
      ctx.fillRect(-POSTER_W, 200, POSTER_W * 2, 26);
      ctx.restore();
      const hasPhoto = Boolean(p.photo);
      if (hasPhoto) {
        const r = 215;
        const px = POSTER_W - 70 - r;
        const py = POSTER_H / 2 + 10;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, r + 14, 0, Math.PI * 2);
        ctx.fillStyle = c.soft;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.clip();
        cover(ctx, p.photo, px - r, py - r, r * 2, r * 2);
        ctx.restore();
        sticker(ctx, p.badge, px - r + 30, py - r + 40, 78, c.soft, c.deep, -0.25);
      }
      const x = hasPhoto ? 72 : POSTER_W / 2;
      const w = hasPhoto ? 640 : POSTER_W - 220;
      const align = hasPhoto ? 'left' : 'center';
      chip(ctx, p.tag, x, 84, c.soft, c.deep, 28, hasPhoto ? 'left' : 'center');
      const used = textBlock(ctx, p.title, { x, y: 170, maxWidth: w, maxLines: 3, size: 100, min: 54, color: WHITE, align, shadow: true });
      let y = 170 + used + 70;
      y = infoRow(ctx, 'date', p.when, x, y, w, 34, WHITE, c.soft, c.main, align);
      infoRow(ctx, 'place', p.place, x, y, w, 30, 'rgba(255,255,255,0.92)', c.soft, c.main, align);
      if (!hasPhoto) sticker(ctx, p.badge, POSTER_W - 150, POSTER_H - 140, 90, c.soft, c.deep, -0.25);
      signature(ctx, 'rgba(255,255,255,0.75)', hasPhoto ? 'left' : 'right');
    },
  },
  {
    id: 'cadre',
    name: 'Cadre',
    wantsPhoto: true,
    draw(ctx, p, c) {
      ctx.fillStyle = c.soft;
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);
      stripes(ctx, 0, 0, POSTER_W, POSTER_H, `${c.main}14`, 44, 16);
      const m = 36;
      const photoH = 372;
      ctx.save();
      rounded(ctx, m, m, POSTER_W - 2 * m, photoH, 30);
      ctx.clip();
      if (p.photo) cover(ctx, p.photo, m, m, POSTER_W - 2 * m, photoH);
      else placeholder(ctx, c, m, m, POSTER_W - 2 * m, photoH);
      ctx.restore();
      chip(ctx, p.tag, m + 26, m + 26, WHITE, c.main, 26);
      const blockW = 150;
      dateBlock(ctx, p.date, POSTER_W - m - blockW - 30, m + photoH - 120, blockW, WHITE, c.deep, c.main);
      const top = m + photoH + 30;
      const used = textBlock(ctx, p.title, { x: m + 10, y: top, maxWidth: POSTER_W - 2 * m - 230, maxLines: 2, size: 72, min: 44, color: c.deep });
      infoRow(ctx, 'place', p.place, m + 10, Math.min(top + used + 56, POSTER_H - 40), POSTER_W - 2 * m - 470, 30, c.main, c.main, c.soft);
      chip(ctx, p.badge, POSTER_W - m - 10, POSTER_H - 128, c.main, WHITE, 26, 'right');
      signature(ctx, `${c.deep}aa`, 'right', POSTER_H - 26);
    },
  },
  {
    id: 'wax',
    name: 'Motif wax',
    wantsPhoto: false,
    draw(ctx, p, c) {
      ctx.fillStyle = c.main;
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);
      // Repeating rings, diamonds and dots, like a printed cloth.
      const step = 150;
      for (let row = 0; row * step < POSTER_H + step; row++) {
        for (let col = 0; col * step < POSTER_W + step; col++) {
          const x = col * step + (row % 2 ? step / 2 : 0);
          const y = row * step;
          ctx.strokeStyle = `${c.soft}80`;
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.arc(x, y, 46, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = `${c.deep}66`;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(x, y, 26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = `${c.soft}`;
          ctx.beginPath();
          ctx.arc(x, y, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `${c.deep}55`;
          ctx.beginPath();
          ctx.moveTo(x + step / 2, y - 30);
          ctx.lineTo(x + step / 2 + 22, y);
          ctx.lineTo(x + step / 2, y + 30);
          ctx.lineTo(x + step / 2 - 22, y);
          ctx.closePath();
          ctx.fill();
        }
      }
      // White card in the middle, just as tall as its words.
      const cw = 880;
      const m = measureBlock(ctx, p.title, { maxWidth: cw - 120, maxLines: 3, size: 84, min: 46 });
      const ch = Math.max(340, 110 + m.height + 150);
      const x = (POSTER_W - cw) / 2;
      const y = (POSTER_H - ch) / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.3)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 14;
      rounded(ctx, x, y, cw, ch, 36);
      ctx.fillStyle = WHITE;
      ctx.fill();
      ctx.restore();
      ctx.save();
      rounded(ctx, x, y, cw, ch, 36);
      ctx.clip();
      ctx.fillStyle = c.soft;
      ctx.fillRect(x, y, cw, 14);
      ctx.restore();
      chip(ctx, p.tag, POSTER_W / 2, y + 36, c.soft, c.deep, 26, 'center');
      textBlock(ctx, p.title, { x: POSTER_W / 2, y: y + 112, maxWidth: cw - 120, maxLines: 3, size: 84, min: 46, color: c.deep, align: 'center' });
      let ty = y + 112 + m.height + 60;
      ty = infoRow(ctx, 'date', p.when, POSTER_W / 2, ty, cw - 120, 32, c.main, c.main, WHITE, 'center');
      infoRow(ctx, 'place', p.place, POSTER_W / 2, ty, cw - 120, 28, '#4b4b4b', c.main, WHITE, 'center');
      sticker(ctx, p.badge, x + cw - 20, y + 10, 80, c.soft, c.deep, 0.22);
      signature(ctx, 'rgba(255,255,255,0.85)', 'right');
    },
  },
  {
    id: 'tech',
    name: 'Tech',
    wantsPhoto: false,
    draw(ctx, p, c) {
      ctx.fillStyle = '#0b0d12';
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);
      // Glow in the palette colour, then a dotted grid.
      const g = ctx.createRadialGradient(POSTER_W * 0.15, POSTER_H * 0.1, 10, POSTER_W * 0.15, POSTER_H * 0.1, 640);
      g.addColorStop(0, `${c.main}aa`);
      g.addColorStop(1, 'rgba(11,13,18,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      for (let x = 24; x < POSTER_W; x += 40) for (let y = 24; y < POSTER_H; y += 40) ctx.fillRect(x, y, 2, 2);
      const hasPhoto = Boolean(p.photo);
      if (hasPhoto) {
        // Photo on the right, cut on a slant, with a neon edge.
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(POSTER_W * 0.64, 0);
        ctx.lineTo(POSTER_W, 0);
        ctx.lineTo(POSTER_W, POSTER_H);
        ctx.lineTo(POSTER_W * 0.52, POSTER_H);
        ctx.closePath();
        ctx.clip();
        cover(ctx, p.photo, POSTER_W * 0.52, 0, POSTER_W * 0.48, POSTER_H);
        ctx.restore();
        ctx.strokeStyle = c.soft;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(POSTER_W * 0.64, 0);
        ctx.lineTo(POSTER_W * 0.52, POSTER_H);
        ctx.stroke();
      } else {
        // Code brackets, big and faint.
        oneLine(ctx, '{ }', POSTER_W - 60, POSTER_H - 120, 600, `700 300px ${TEXT}`, `${c.soft}22`, 'right');
      }
      const w = hasPhoto ? POSTER_W * 0.5 : POSTER_W - 140;
      ctx.fillStyle = c.soft;
      ctx.fillRect(64, 64, 10, 112);
      oneLine(ctx, `</> ${p.tag}`, 96, 108, w, `700 30px ${TEXT}`, c.soft);
      chip(ctx, p.badge, 96, 128, `${c.soft}26`, c.soft, 22);
      const used = textBlock(ctx, p.title, { x: 64, y: 232, maxWidth: w - 20, maxLines: 3, size: 88, min: 46, color: WHITE, family: TEXT, weight: 700, lineHeight: 1.02 });
      let y = 232 + used + 66;
      y = infoRow(ctx, 'date', p.when, 64, y, w, 32, c.soft, c.soft, '#0b0d12');
      infoRow(ctx, 'place', p.place, 64, Math.min(y, POSTER_H - 76), w, 28, 'rgba(255,255,255,0.82)', c.soft, '#0b0d12');
      signature(ctx, 'rgba(255,255,255,0.6)', 'left');
    },
  },
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
export const paletteById = (id: string) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Draws one poster on `canvas` (resized to POSTER_W × POSTER_H, or scaled down for thumbnails). */
export function drawPoster(canvas: HTMLCanvasElement, template: Template, palette: Palette, input: PosterInput, scale = 1, preview = false): void {
  canvas.width = Math.round(POSTER_W * scale);
  canvas.height = Math.round(POSTER_H * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, POSTER_W, POSTER_H);
  template.draw(ctx, input, palette);
  if (preview) {
    // « APERÇU » across the preview: the clean poster comes when it is used.
    ctx.save();
    ctx.translate(POSTER_W / 2, POSTER_H / 2);
    ctx.rotate(-0.35);
    ctx.font = `700 120px ${TEXT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 3;
    for (const dy of [-230, 0, 230]) {
      ctx.fillText('APERÇU', 0, dy);
      ctx.strokeText('APERÇU', 0, dy);
    }
    ctx.restore();
  }
}

/** The fonts used on the posters, loaded before drawing so the first poster isn't in a fallback font. */
export async function loadPosterFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all(['600 64px Fredoka', '600 32px "Instrument Sans"', '700 32px "Instrument Sans"', '700 32px "Instrument Sans"'].map((f) => document.fonts.load(f).catch(() => undefined)));
}

/** The finished poster as a JPEG file, ready to upload like a photo. */
export function posterFile(canvas: HTMLCanvasElement, name = 'affiche.jpg'): Promise<File> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], name, { type: 'image/jpeg' })) : reject(new Error("L'affiche n'a pas pu être créée."))), 'image/jpeg', 0.9),
  );
}
