'use strict';

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ICON_SIZE = 512;

/**
 * Maps Capital Boss AchievementIconId values to exact Lucide icon source files
 * already installed in node_modules/lucide-react-native (matching AchievementsScreen.tsx).
 */
const LUCIDE_ICON_FILE_MAP = Object.freeze({
  crown: 'crown',
  trending_up: 'trending-up',
  building: 'building-complex',
  layers: 'layers',
  network: 'network',
  sparkles: 'sparkles',
  candlestick: 'chart-candlestick',
  coins: 'coins',
  home: 'house',
  coffee: 'coffee',
  gamepad: 'gamepad-2',
  cloud: 'cloud',
  car: 'car',
  trophy: 'trophy',
  gavel: 'gavel',
  plane: 'plane',
  landmark: 'landmark',
  hammer: 'hammer',
  shirt: 'shirt',
  brain: 'brain',
  shield: 'shield-check',
  anchor: 'anchor',
  gem: 'gem',
  pointer: 'pointer',
  zap: 'zap',
  calendar: 'calendar-check',
  flame: 'flame',
  eye: 'eye',
  star: 'star',
  award: 'award',
});

/** Exact Obsidian rarity colors aligned with src/theme/tokens.ts */
const RARITY_PALETTES = Object.freeze({
  common: { primary: [184, 184, 196], bright: [238, 238, 244], deep: [52, 52, 60], bgTop: [24, 24, 30], bgBot: [10, 10, 13] },
  uncommon: { primary: [34, 197, 94], bright: [134, 239, 172], deep: [16, 78, 42], bgTop: [14, 30, 22], bgBot: [8, 12, 11] },
  rare: { primary: [59, 130, 246], bright: [147, 197, 253], deep: [23, 56, 122], bgTop: [14, 24, 42], bgBot: [8, 11, 16] },
  epic: { primary: [168, 85, 247], bright: [216, 180, 254], deep: [82, 32, 132], bgTop: [26, 16, 40], bgBot: [10, 9, 15] },
  legendary: { primary: [234, 179, 8], bright: [254, 240, 138], deep: [118, 80, 10], bgTop: [34, 26, 12], bgBot: [11, 10, 9] },
  mythic: { primary: [244, 63, 94], bright: [254, 178, 194], deep: [128, 20, 46], bgTop: [38, 14, 22], bgBot: [11, 8, 12] },
});

/** Category silhouette geometry (distinct medallion shapes per achievement category) */
const CATEGORY_SHAPES = Object.freeze({
  empire: 'octagon',
  businesses: 'rounded_square',
  markets: 'diamond_frame',
  mastery: 'hex',
  luxury: 'circle',
  earnings: 'squircle',
  contracts: 'shield',
  secrets: 'star_crest',
});

const iconCache = new Map();

function loadLucideIconNodes(rootDir, iconId) {
  if (iconCache.has(iconId)) return iconCache.get(iconId);
  const fileName = LUCIDE_ICON_FILE_MAP[iconId] || 'award';
  const filePath = path.join(rootDir, 'node_modules/lucide-react-native/dist/cjs/icons', `${fileName}.js`);
  const src = fs.readFileSync(filePath, 'utf8');
  const match = /const __iconData = (\{[\s\S]*?\n\});/.exec(src);
  if (!match) {
    throw new Error(`Failed to parse Lucide vector data from ${filePath}`);
  }
  // Parse pure object literal exported by lucide-react-native icon modules
  const data = new Function(`return (${match[1]});`)();
  iconCache.set(iconId, data.node);
  return data.node;
}

// ---------------------------------------------------------------------------
// SVG path parser -> list of polylines (flattens M/L/H/V/C/S/Q/T/A/Z)
// ---------------------------------------------------------------------------
function tokenizePath(d) {
  const tokens = [];
  const re = /([a-zA-Z])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  let m;
  while ((m = re.exec(d)) !== null) {
    tokens.push(m[1] ? { type: 'cmd', val: m[1] } : { type: 'num', val: parseFloat(m[2]) });
  }
  return tokens;
}

function cubicBezierPoints(p0, p1, p2, p3, steps = 16) {
  const pts = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push([
      mt * mt * mt * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t * t * t * p3[0],
      mt * mt * mt * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}

function quadBezierPoints(p0, p1, p2, steps = 12) {
  const pts = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push([
      mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0],
      mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1],
    ]);
  }
  return pts;
}

function arcToPoints(x1, y1, rxRaw, ryRaw, phiDeg, largeArc, sweep, x2, y2, steps = 20) {
  if (x1 === x2 && y1 === y2) return [];
  let rx = Math.abs(rxRaw);
  let ry = Math.abs(ryRaw);
  if (rx === 0 || ry === 0) return [[x2, y2]];

  const phi = (phiDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;

  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    const s = Math.sqrt(lam);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2);
  const den = Math.max(1e-12, rx2 * y1p2 + ry2 * x1p2);
  const sign = largeArc === sweep ? -1 : 1;
  const coef = sign * Math.sqrt(num / den);
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const vecAngle = (ux, uy, vx, vy) => {
    const dot = ux * vx + uy * vy;
    const mag = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
    const ang = Math.acos(Math.min(1, Math.max(-1, dot / Math.max(1e-12, mag))));
    return ux * vy - uy * vx < 0 ? -ang : ang;
  };

  const theta1 = vecAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = vecAngle(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry,
  );
  if (!sweep && dTheta > 0) dTheta -= Math.PI * 2;
  else if (sweep && dTheta < 0) dTheta += Math.PI * 2;

  const pts = [];
  for (let i = 1; i <= steps; i += 1) {
    const ang = theta1 + (dTheta * i) / steps;
    const px = rx * Math.cos(ang);
    const py = ry * Math.sin(ang);
    pts.push([cosPhi * px - sinPhi * py + cx, sinPhi * px + cosPhi * py + cy]);
  }
  return pts;
}

function parsePathToPolylines(d) {
  const tokens = tokenizePath(d);
  const polylines = [];
  let current = [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCtrlX = 0;
  let lastCtrlY = 0;
  let lastCmd = '';

  const readNum = () => tokens[i++].val;
  const hasNum = () => i < tokens.length && tokens[i].type === 'num';

  while (i < tokens.length) {
    if (tokens[i].type === 'cmd') cmd = tokens[i++].val;
    if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const uc = cmd.toUpperCase();

    if (uc === 'M') {
      if (current.length > 1) polylines.push(current);
      const nx = (rel ? cx : 0) + readNum();
      const ny = (rel ? cy : 0) + readNum();
      cx = nx;
      cy = ny;
      sx = nx;
      sy = ny;
      current = [[cx, cy]];
      cmd = rel ? 'l' : 'L';
      lastCmd = 'M';
    } else if (uc === 'L') {
      while (hasNum()) {
        const nx = (rel ? cx : 0) + readNum();
        const ny = (rel ? cy : 0) + readNum();
        cx = nx;
        cy = ny;
        current.push([cx, cy]);
        lastCmd = 'L';
      }
    } else if (uc === 'H') {
      while (hasNum()) {
        cx = (rel ? cx : 0) + readNum();
        current.push([cx, cy]);
        lastCmd = 'H';
      }
    } else if (uc === 'V') {
      while (hasNum()) {
        cy = (rel ? cy : 0) + readNum();
        current.push([cx, cy]);
        lastCmd = 'V';
      }
    } else if (uc === 'C') {
      while (hasNum()) {
        const x1 = (rel ? cx : 0) + readNum();
        const y1 = (rel ? cy : 0) + readNum();
        const x2 = (rel ? cx : 0) + readNum();
        const y2 = (rel ? cy : 0) + readNum();
        const x = (rel ? cx : 0) + readNum();
        const y = (rel ? cy : 0) + readNum();
        current.push(...cubicBezierPoints([cx, cy], [x1, y1], [x2, y2], [x, y]));
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x;
        cy = y;
        lastCmd = 'C';
      }
    } else if (uc === 'S') {
      while (hasNum()) {
        const rx = lastCmd === 'C' || lastCmd === 'S' ? 2 * cx - lastCtrlX : cx;
        const ry = lastCmd === 'C' || lastCmd === 'S' ? 2 * cy - lastCtrlY : cy;
        const x2 = (rel ? cx : 0) + readNum();
        const y2 = (rel ? cy : 0) + readNum();
        const x = (rel ? cx : 0) + readNum();
        const y = (rel ? cy : 0) + readNum();
        current.push(...cubicBezierPoints([cx, cy], [rx, ry], [x2, y2], [x, y]));
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x;
        cy = y;
        lastCmd = 'S';
      }
    } else if (uc === 'Q') {
      while (hasNum()) {
        const x1 = (rel ? cx : 0) + readNum();
        const y1 = (rel ? cy : 0) + readNum();
        const x = (rel ? cx : 0) + readNum();
        const y = (rel ? cy : 0) + readNum();
        current.push(...quadBezierPoints([cx, cy], [x1, y1], [x, y]));
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x;
        cy = y;
        lastCmd = 'Q';
      }
    } else if (uc === 'T') {
      while (hasNum()) {
        const rx = lastCmd === 'Q' || lastCmd === 'T' ? 2 * cx - lastCtrlX : cx;
        const ry = lastCmd === 'Q' || lastCmd === 'T' ? 2 * cy - lastCtrlY : cy;
        const x = (rel ? cx : 0) + readNum();
        const y = (rel ? cy : 0) + readNum();
        current.push(...quadBezierPoints([cx, cy], [rx, ry], [x, y]));
        lastCtrlX = rx;
        lastCtrlY = ry;
        cx = x;
        cy = y;
        lastCmd = 'T';
      }
    } else if (uc === 'A') {
      while (hasNum()) {
        const rx = readNum();
        const ry = readNum();
        const rot = readNum();
        const large = readNum() !== 0;
        const sweep = readNum() !== 0;
        const x = (rel ? cx : 0) + readNum();
        const y = (rel ? cy : 0) + readNum();
        current.push(...arcToPoints(cx, cy, rx, ry, rot, large, sweep, x, y));
        cx = x;
        cy = y;
        lastCmd = 'A';
      }
    } else if (uc === 'Z') {
      if (current.length > 0) current.push([sx, sy]);
      if (current.length > 1) polylines.push(current);
      current = [];
      cx = sx;
      cy = sy;
      lastCmd = 'Z';
    } else {
      break;
    }
  }
  if (current.length > 1) polylines.push(current);
  return polylines;
}

function lucideNodesToPolylines(nodes) {
  const polylines = [];
  for (const [tag, attrs] of nodes) {
    if (tag === 'path' && attrs.d) {
      polylines.push(...parsePathToPolylines(attrs.d));
    } else if (tag === 'line') {
      polylines.push([
        [Number(attrs.x1), Number(attrs.y1)],
        [Number(attrs.x2), Number(attrs.y2)],
      ]);
    } else if (tag === 'circle') {
      const cx = Number(attrs.cx);
      const cy = Number(attrs.cy);
      const r = Number(attrs.r);
      const pts = [];
      for (let k = 0; k <= 40; k += 1) {
        const a = (k / 40) * Math.PI * 2;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      polylines.push(pts);
    } else if (tag === 'rect') {
      const x = Number(attrs.x || 0);
      const y = Number(attrs.y || 0);
      const w = Number(attrs.width);
      const h = Number(attrs.height);
      const rx = Math.min(Number(attrs.rx || 0), w / 2);
      const ry = Math.min(Number(attrs.ry || rx || 0), h / 2);
      if (rx <= 0 && ry <= 0) {
        polylines.push([
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
          [x, y],
        ]);
      } else {
        const pts = [];
        const corners = [
          [x + w - rx, y + ry, -Math.PI / 2, 0],
          [x + w - rx, y + h - ry, 0, Math.PI / 2],
          [x + rx, y + h - ry, Math.PI / 2, Math.PI],
          [x + rx, y + ry, Math.PI, Math.PI * 1.5],
        ];
        for (const [ccx, ccy, a0, a1] of corners) {
          for (let k = 0; k <= 8; k += 1) {
            const a = a0 + ((a1 - a0) * k) / 8;
            pts.push([ccx + Math.cos(a) * rx, ccy + Math.sin(a) * ry]);
          }
        }
        pts.push(pts[0]);
        polylines.push(pts);
      }
    }
  }
  return polylines;
}

// ---------------------------------------------------------------------------
// Signed-distance helpers for medallion silhouettes & anti-aliased blending
// ---------------------------------------------------------------------------
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function blendPixel(data, width, x, y, r, g, b, a) {
  if (a <= 0) return;
  const idx = (y * width + x) * 4;
  const inv = 1 - a;
  const da = data[idx + 3] / 255;
  const outA = a + da * inv;
  if (outA <= 0) return;
  data[idx] = Math.round((r * a + data[idx] * da * inv) / outA);
  data[idx + 1] = Math.round((g * a + data[idx + 1] * da * inv) / outA);
  data[idx + 2] = Math.round((b * a + data[idx + 2] * da * inv) / outA);
  data[idx + 3] = Math.round(outA * 255);
}

function sdfPolygon(px, py, radius, sides, rotRad = -Math.PI / 2) {
  const angle = Math.atan2(py, px) - rotRad;
  const sector = (Math.PI * 2) / sides;
  const half = sector / 2;
  const a = (((angle % sector) + sector) % sector) - half;
  const r = Math.hypot(px, py);
  const apothem = radius * Math.cos(half);
  return r * Math.cos(a) - apothem;
}

function sdfRoundBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdfShape(shape, px, py, radius) {
  switch (shape) {
    case 'octagon':
      return sdfPolygon(px, py, radius, 8, Math.PI / 8) - 6;
    case 'hex':
      return sdfPolygon(px, py, radius * 1.01, 6, 0) - 8;
    case 'rounded_square':
      return sdfRoundBox(px, py, radius * 0.88, radius * 0.88, 56);
    case 'squircle':
      return sdfRoundBox(px, py, radius * 0.89, radius * 0.89, 88);
    case 'diamond_frame': {
      const rot = Math.PI / 4;
      const rx = px * Math.cos(rot) - py * Math.sin(rot);
      const ry = px * Math.sin(rot) + py * Math.cos(rot);
      return sdfRoundBox(rx, ry, radius * 0.78, radius * 0.78, 42);
    }
    case 'shield': {
      // Taper lower half into an executive shield silhouette
      const taper = py > 0 ? 1 - (py / (radius * 1.15)) * 0.34 : 1;
      const sx = px / Math.max(0.55, taper);
      return sdfRoundBox(sx, py + (py > 10 ? 4 : 0), radius * 0.84, radius * 0.90, 52);
    }
    case 'star_crest': {
      const r = Math.hypot(px, py);
      const a = Math.atan2(py, px);
      const wave = Math.cos(a * 8) * 10;
      return r - (radius * 0.92 + wave);
    }
    default:
      return Math.hypot(px, py) - radius * 0.95;
  }
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-8) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * vx + (py - y1) * vy) / lenSq;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function strokePolylines(data, size, polylines, strokeWidth, colorRgb, alphaScale = 1, offsetX = 0, offsetY = 0) {
  const half = strokeWidth / 2;
  const pad = Math.ceil(half + 3);
  for (const poly of polylines) {
    for (let i = 0; i < poly.length - 1; i += 1) {
      const x1 = poly[i][0] + offsetX;
      const y1 = poly[i][1] + offsetY;
      const x2 = poly[i + 1][0] + offsetX;
      const y2 = poly[i + 1][1] + offsetY;
      const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad));
      const maxX = Math.min(size - 1, Math.ceil(Math.max(x1, x2) + pad));
      const minY = Math.max(0, Math.floor(Math.min(y1, y2) - pad));
      const maxY = Math.min(size - 1, Math.ceil(Math.max(y1, y2) + pad));
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const d = distToSegment(x + 0.5, y + 0.5, x1, y1, x2, y2);
          if (d <= half + 1.2) {
            const cov = clamp01(half + 0.7 - d) * alphaScale;
            blendPixel(data, size, x, y, colorRgb[0], colorRgb[1], colorRgb[2], cov);
          }
        }
      }
    }
  }
}

function fillCircle(data, size, cx, cy, r, rgb, alpha = 1) {
  const minX = Math.max(0, Math.floor(cx - r - 2));
  const maxX = Math.min(size - 1, Math.ceil(cx + r + 2));
  const minY = Math.max(0, Math.floor(cy - r - 2));
  const maxY = Math.min(size - 1, Math.ceil(cy + r + 2));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d <= r + 1.2) {
        blendPixel(data, size, x, y, rgb[0], rgb[1], rgb[2], clamp01(r + 0.6 - d) * alpha);
      }
    }
  }
}

function renderSingleAchievementIcon(rootDir, entry, indexInCategory, countInCategory) {
  const png = new PNG({ width: ICON_SIZE, height: ICON_SIZE, colorType: 6 });
  const data = png.data;
  const palette = RARITY_PALETTES[entry.rarity] || RARITY_PALETTES.common;
  const shape = CATEGORY_SHAPES[entry.category] || 'circle';
  const cx = ICON_SIZE / 2;
  const cy = ICON_SIZE / 2;
  const outerR = 224;
  const innerR = 194;

  // Deterministic subtle angle offset per achievement for distinct gleaming specular highlight
  const sheenAngle = -Math.PI * 0.75 + ((entry.listOrder % 7) - 3) * 0.08;
  const sheenDirX = Math.cos(sheenAngle);
  const sheenDirY = Math.sin(sheenAngle);

  for (let y = 0; y < ICON_SIZE; y += 1) {
    const py = y + 0.5 - cy;
    for (let x = 0; x < ICON_SIZE; x += 1) {
      const px = x + 0.5 - cx;
      const distOut = sdfShape(shape, px, py, outerR);
      const idx = (y * ICON_SIZE + x) * 4;

      if (distOut > 1.5) {
        // Subtle outer soft shadow/glow inside transparent canvas
        const glow = Math.exp(-Math.max(0, distOut) / 14) * 0.22;
        data[idx] = palette.primary[0];
        data[idx + 1] = palette.primary[1];
        data[idx + 2] = palette.primary[2];
        data[idx + 3] = Math.round(glow * 255);
        continue;
      }

      const outerCov = clamp01(0.8 - distOut);
      const distIn = sdfShape(shape, px, py, innerR);

      // Metallic bevel ring between innerR and outerR
      const normY = clamp01((y / ICON_SIZE));
      const len = Math.max(1, Math.hypot(px, py));
      const sheen = Math.pow(clamp01((px * sheenDirX + py * sheenDirY) / len * 0.5 + 0.5), 2.2);

      let rr = palette.bgTop[0] * (1 - normY) + palette.bgBot[0] * normY;
      let gg = palette.bgTop[1] * (1 - normY) + palette.bgBot[1] * normY;
      let bb = palette.bgTop[2] * (1 - normY) + palette.bgBot[2] * normY;

      if (distIn > -1) {
        // Outer metallic rarity frame
        const rimT = clamp01((distIn + 1) / 30);
        const rimHighlight = sheen * 0.65 + 0.35;
        const fr = palette.deep[0] * (1 - rimHighlight) + palette.bright[0] * rimHighlight;
        const fg = palette.deep[1] * (1 - rimHighlight) + palette.bright[1] * rimHighlight;
        const fb = palette.deep[2] * (1 - rimHighlight) + palette.bright[2] * rimHighlight;
        const blend = clamp01(distIn + 1.0);
        // Dark crisp inner lip at edge of bezel
        const lip = distIn >= 0 && distIn < 5 ? 0.55 : 1.0;
        rr = rr * (1 - blend) + (fr * 0.72 + palette.primary[0] * 0.28 * rimT) * lip * blend;
        gg = gg * (1 - blend) + (fg * 0.72 + palette.primary[1] * 0.28 * rimT) * lip * blend;
        bb = bb * (1 - blend) + (fb * 0.72 + palette.primary[2] * 0.28 * rimT) * lip * blend;
      } else {
        // Radial inner Obsidian aura glow
        const radial = Math.max(0, 1 - len / 182);
        const glowAmt = Math.pow(radial, 1.8) * (entry.rarity === 'mythic' ? 0.42 : entry.rarity === 'legendary' ? 0.38 : 0.28);
        rr += (palette.primary[0] - rr) * glowAmt;
        gg += (palette.primary[1] - gg) * glowAmt;
        bb += (palette.primary[2] - bb) * glowAmt;

        // Subtle concentric prestige ring lines inside medallion
        const ring1 = Math.abs(len - 152);
        if (ring1 < 1.6) {
          const a = clamp01(1.6 - ring1) * 0.24;
          rr += (palette.bright[0] - rr) * a;
          gg += (palette.bright[1] - gg) * a;
          bb += (palette.bright[2] - bb) * a;
        }
        // Subtle top-left diagonal light sheen inside medallion
        const diag = Math.max(0, 1 - Math.abs(px + py + 70) / 140) * 0.08;
        rr += 255 * diag;
        gg += 255 * diag;
        bb += 255 * diag;
      }

      data[idx] = Math.min(255, Math.max(0, Math.round(rr)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(gg)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(bb)));
      data[idx + 3] = Math.round(outerCov * 255);
    }
  }

  // Unique prestige orbital pips along the bottom arc so achievements in the same category/icon tier clearly differentiate
  const pipTotal = Math.min(6, Math.max(1, countInCategory > 6 ? ((indexInCategory % 6) + 1) : indexInCategory + 1));
  const pipSpan = Math.min(1.15, (pipTotal - 1) * 0.22);
  for (let p = 0; p < pipTotal; p += 1) {
    const a = Math.PI / 2 - pipSpan / 2 + (pipTotal === 1 ? 0 : (p / (pipTotal - 1)) * pipSpan);
    const px = cx + Math.cos(a) * 152;
    const py = cy + Math.sin(a) * 152;
    fillCircle(data, ICON_SIZE, px, py, 7.5, palette.deep, 0.95);
    fillCircle(data, ICON_SIZE, px, py, 5.2, palette.bright, 0.95);
  }

  // Top rarity jewel / chevron crown marker (scales with rarity tier!)
  const rarityRank = { common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5, mythic: 6 }[entry.rarity] || 1;
  const topDots = rarityRank;
  const topSpan = (topDots - 1) * 0.16;
  for (let k = 0; k < topDots; k += 1) {
    const a = -Math.PI / 2 - topSpan / 2 + (topDots === 1 ? 0 : (k / (topDots - 1)) * topSpan);
    const px = cx + Math.cos(a) * 152;
    const py = cy + Math.sin(a) * 152;
    fillCircle(data, ICON_SIZE, px, py, 4.5, palette.bright, rarityRank >= 4 ? 1.0 : 0.72);
  }

  // Subtle corner accent ticks for incremental achievements (visual signifier of progressive tracking)
  if (entry.incremental) {
    const tickPolys = [];
    for (let t = 0; t < 12; t += 1) {
      const a = -Math.PI / 2 + (t / 12) * Math.PI * 2;
      if (Math.abs(Math.cos(a)) < 0.35) continue;
      tickPolys.push([
        [cx + Math.cos(a) * 165, cy + Math.sin(a) * 165],
        [cx + Math.cos(a) * 176, cy + Math.sin(a) * 176],
      ]);
    }
    strokePolylines(data, ICON_SIZE, tickPolys, 5, palette.primary, 0.65);
  }

  // Draw the centered Lucide achievement emblem (scaled from 24x24 -> 212x212)
  const nodes = loadLucideIconNodes(rootDir, entry.icon);
  const rawPolylines = lucideNodesToPolylines(nodes);
  const iconScale = entry.hidden ? 8.1 : 8.8;
  const iconOffset = cx - 12 * iconScale;
  const transformed = rawPolylines.map((poly) =>
    poly.map(([x, y]) => [x * iconScale + iconOffset, y * iconScale + iconOffset]),
  );

  // Soft dark drop shadow
  strokePolylines(data, ICON_SIZE, transformed, 24, [0, 0, 0], 0.45, 0, 10);
  // Subtle colored halo glow
  strokePolylines(data, ICON_SIZE, transformed, 26, palette.primary, 0.32, 0, 0);
  // Main metallic crisp emblem stroke
  strokePolylines(data, ICON_SIZE, transformed, 15.5, palette.bright, 1.0, 0, 0);

  // Subtle lock/mystery dot for hidden achievements
  if (entry.hidden) {
    fillCircle(data, ICON_SIZE, cx + 96, cy - 96, 18, palette.deep, 0.95);
    fillCircle(data, ICON_SIZE, cx + 96, cy - 96, 13, palette.primary, 0.95);
    fillCircle(data, ICON_SIZE, cx + 96, cy - 96, 5.5, palette.bright, 1.0);
  }

  return PNG.sync.write(png, { colorType: 6 });
}

// Tiny crisp 3x5 bitmap font for contact-sheet numeric labels (#01..#70)
const DIGITS = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '001', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '#': ['101', '111', '101', '111', '101'],
  'H': ['101', '101', '111', '101', '101'],
  'I': ['111', '010', '010', '010', '111'],
};

function drawBitmapLabel(data, width, height, text, ox, oy, scale, rgb) {
  let cursorX = ox;
  for (const ch of text) {
    const glyph = DIGITS[ch];
    if (glyph) {
      for (let r = 0; r < glyph.length; r += 1) {
        for (let c = 0; c < glyph[r].length; c += 1) {
          if (glyph[r][c] === '1') {
            for (let sy = 0; sy < scale; sy += 1) {
              for (let sx = 0; sx < scale; sx += 1) {
                const px = cursorX + c * scale + sx;
                const py = oy + r * scale + sy;
                if (px >= 0 && px < width && py >= 0 && py < height) {
                  blendPixel(data, width, px, py, rgb[0], rgb[1], rgb[2], 1);
                }
              }
            }
          }
        }
      }
      cursorX += 4 * scale;
    } else {
      cursorX += 2 * scale;
    }
  }
}

function renderContactSheet(entries, iconBuffers) {
  const cols = 10;
  const rows = 7;
  const tileSize = 128;
  const pad = 16;
  const labelH = 24;
  const sheetW = cols * (tileSize + pad) + pad;
  const sheetH = rows * (tileSize + labelH + pad) + pad;
  const sheet = new PNG({ width: sheetW, height: sheetH, colorType: 6 });

  // Solid Obsidian sheet background (#09090C)
  for (let i = 0; i < sheet.data.length; i += 4) {
    sheet.data[i] = 9;
    sheet.data[i + 1] = 9;
    sheet.data[i + 2] = 12;
    sheet.data[i + 3] = 255;
  }

  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = pad + col * (tileSize + pad);
    const oy = pad + row * (tileSize + labelH + pad);
    const decoded = PNG.sync.read(iconBuffers[idx]);

    // 4x4 box-filtered downsample from 512x512 -> 128x128
    for (let dy = 0; dy < tileSize; dy += 1) {
      for (let dx = 0; dx < tileSize; dx += 1) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sa = 0;
        for (let ky = 0; ky < 4; ky += 1) {
          for (let kx = 0; kx < 4; kx += 1) {
            const sIdx = ((dy * 4 + ky) * ICON_SIZE + (dx * 4 + kx)) * 4;
            const a = decoded.data[sIdx + 3] / 255;
            sr += decoded.data[sIdx] * a;
            sg += decoded.data[sIdx + 1] * a;
            sb += decoded.data[sIdx + 2] * a;
            sa += a;
          }
        }
        if (sa > 0) {
          blendPixel(
            sheet.data,
            sheetW,
            ox + dx,
            oy + dy,
            sr / sa,
            sg / sa,
            sb / sa,
            clamp01(sa / 16),
          );
        }
      }
    }

    const palette = RARITY_PALETTES[entry.rarity] || RARITY_PALETTES.common;
    const tag = `#${String(entry.listOrder).padStart(2, '0')}${entry.incremental ? ' I' : ''}${entry.hidden ? ' H' : ''}`;
    drawBitmapLabel(sheet.data, sheetW, sheetH, tag, ox + 10, oy + tileSize + 5, 2, palette.bright);
  }

  return PNG.sync.write(sheet, { colorType: 6 });
}

function generateAllAchievementIcons(rootDir, entries, iconsOutDir) {
  fs.mkdirSync(iconsOutDir, { recursive: true });
  const catCounters = {};
  const catTotals = {};
  for (const e of entries) {
    catTotals[e.category] = (catTotals[e.category] || 0) + 1;
  }

  const buffers = [];
  for (const entry of entries) {
    const idxInCat = catCounters[entry.category] || 0;
    catCounters[entry.category] = idxInCat + 1;
    const buf = renderSingleAchievementIcon(rootDir, entry, idxInCat, catTotals[entry.category]);
    fs.writeFileSync(path.join(iconsOutDir, entry.iconFileName), buf);
    buffers.push(buf);
  }

  const contactSheetBuf = renderContactSheet(entries, buffers);
  return { buffers, contactSheetBuf };
}

module.exports = {
  ICON_SIZE,
  LUCIDE_ICON_FILE_MAP,
  RARITY_PALETTES,
  generateAllAchievementIcons,
};
