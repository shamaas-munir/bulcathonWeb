/**
 * scene3d.js: the Three.js parts of CRUMB · Escape the Internet.
 *
 * Two scenes, both built only from primitives and CanvasTextures:
 *   - mountIntroTin: a lithographed Danish butter-cookie tin you can spin.
 *     Hover or tap it and the lid jiggles so CRUMB can peek out. openLid()
 *     lifts the lid off to the side.
 *   - mountWinScene: the tin stands open, CRUMB floats up, cracks and
 *     bursts into crumbs and gold foil, then the empty tin turns slowly.
 *
 * Every public function fails soft. Without WebGL, or on any error, it
 * returns a no-op handle and adds `scene3d--fallback` to the container so
 * CSS can show a flat illustration instead.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ------------------------------------------------------------------ */
/* Palette and shared constants                                        */
/* ------------------------------------------------------------------ */

const C = {
  tin: '#1d3a8f',
  tinDark: '#142a6b',
  tinLight: '#2f55b8',
  gold: '#d4a84b',
  goldDark: '#9c7426',
  goldLight: '#f0d58c',
  paper: '#f7f8fb',
  paperShade: '#e6e9f2',
  biscuit: '#e0a955',
  biscuitEdge: '#b9792c',
  biscuitLight: '#f1c983',
  jam: '#c8323c',
  ink: '#16213f',
};

/* The same drawings are rendered twice: once in colour, once as a
   metalness map. Gold foil becomes fully metallic, blue lacquer half
   metallic and paper/jam not metallic at all. */
const METAL = {
  tin: '#707070', tinDark: '#606060', tinLight: '#7a7a7a', motif: '#808080',
  gold: '#ffffff', goldDark: '#e6e6e6', goldLight: '#ffffff',
  paper: '#000000', paperShade: '#000000', jam: '#141414', ink: '#101010',
};
const COLOR = { ...C, motif: 'rgba(66, 104, 201, 0.85)' };

// Tin dimensions in world units.
const TIN_R = 1.0; // body radius
const TIN_H = 0.9; // body height
const LID_R = 1.035; // lid radius (slips over the body)
const LID_H = 0.22; // lid skirt height
const FLOOR_Y = TIN_H - 0.24; // the paper insert the cookies sit on

const DISPLAY_FONT = '"Bagel Fat One", "Arial Black", system-ui, sans-serif';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOutSine = (t) => -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2;
const easeInCubic = (t) => Math.pow(clamp(t, 0, 1), 3);

/** Deterministic PRNG so the scene looks the same on every load. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cheap smooth-ish pseudo noise from layered sines (good enough for dough). */
function wobble(x, y, z) {
  return (
    Math.sin(x * 1.7 + y * 2.3) * 0.5 +
    Math.sin(y * 3.1 - z * 1.3 + 1.7) * 0.3 +
    Math.sin(z * 4.7 + x * 2.9 + 0.4) * 0.2
  );
}

/** Stable random value for a vertex position (keeps shared corners welded). */
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Load the display font once; canvas textures redraw when it arrives. */
let fontPromise = null;
function displayFontReady() {
  if (!fontPromise) {
    try {
      fontPromise = document.fonts
        ? document.fonts.load(`64px ${DISPLAY_FONT}`).then(() => true).catch(() => false)
        : Promise.resolve(false);
    } catch {
      fontPromise = Promise.resolve(false);
    }
  }
  return fontPromise;
}

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/** Text with manual letter spacing, centred on x. */
function fillSpaced(ctx, text, x, y, spacing) {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = x - total / 2;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((ch, i) => {
    ctx.fillText(ch, cx, y);
    cx += widths[i] + spacing;
  });
  ctx.textAlign = prevAlign;
}

/** Text running clockwise around a full circle, letters spread evenly. */
function fillArcText(ctx, text, cx, cy, r) {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  const extra = (Math.PI * 2 * r - total) / chars.length;
  let a = -Math.PI / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  chars.forEach((ch, i) => {
    const half = (widths[i] / 2) / r;
    a += half;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    a += half + extra / r;
  });
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function diamond(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x, y + s);
  ctx.lineTo(x - s, y);
  ctx.closePath();
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* Lithograph drawings                                                 */
/* ------------------------------------------------------------------ */

/** Tiny repeating cookie and padlock motifs, the tin's wallpaper. */
function drawMotifPattern(ctx, x0, y0, x1, y1, P) {
  ctx.save();
  ctx.fillStyle = P.motif;
  ctx.strokeStyle = P.motif;
  ctx.lineWidth = 2;
  let row = 0;
  for (let y = y0; y <= y1; y += 38, row++) {
    let col = 0;
    for (let x = x0 + (row % 2) * 27; x <= x1; x += 54, col++) {
      if ((row + col) % 2 === 0) {
        // cookie: ring with three chocolate dots
        circle(ctx, x, y, 7);
        ctx.stroke();
        circle(ctx, x - 2.5, y - 2, 1.4); ctx.fill();
        circle(ctx, x + 2.5, y - 1, 1.4); ctx.fill();
        circle(ctx, x, y + 3, 1.4); ctx.fill();
      } else {
        // padlock: shackle + body
        ctx.beginPath();
        ctx.arc(x, y - 2, 4, Math.PI, 0);
        ctx.stroke();
        ctx.fillRect(x - 6, y - 2, 12, 9);
      }
    }
  }
  ctx.restore();
}

/** Gold double rule plus a hanging scalloped border (top edge of a band). */
function drawScallopBand(ctx, W, P) {
  ctx.fillStyle = P.tinDark;
  ctx.fillRect(0, 0, W, 12);
  ctx.fillStyle = P.gold;
  ctx.fillRect(0, 13, W, 5);
  ctx.fillRect(0, 22, W, 2);
  for (let x = 12; x < W + 24; x += 24) {
    ctx.fillStyle = P.goldDark;
    ctx.beginPath();
    ctx.arc(x, 25, 11, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = P.gold;
    ctx.beginPath();
    ctx.arc(x, 25, 9, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = P.tinDark;
    circle(ctx, x, 29, 2.6);
    ctx.fill();
  }
}

/** Oval paper cartouche with the CRUMB wordmark. */
function drawCartouche(ctx, cx, cy, P) {
  const rx = 250;
  const ry = 100;
  ctx.save();
  ctx.translate(cx, cy);
  // scalloped gold frame
  ctx.fillStyle = P.gold;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    circle(ctx, Math.cos(a) * (rx + 12), Math.sin(a) * (ry + 12), 8);
    ctx.fill();
  }
  ctx.fillStyle = P.goldDark;
  ctx.beginPath(); ctx.ellipse(0, 0, rx + 13, ry + 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = P.gold;
  ctx.beginPath(); ctx.ellipse(0, 0, rx + 9, ry + 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = P.paper;
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = P.gold;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 0, rx - 10, ry - 10, 0, 0, Math.PI * 2); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = P.ink;
  ctx.font = `15px ${DISPLAY_FONT}`;
  fillSpaced(ctx, 'FINEST BROWSER BUTTER COOKIES', 0, -64, 3);
  // wordmark with an offset gold shadow, like a two-plate print
  ctx.font = `104px ${DISPLAY_FONT}`;
  ctx.fillStyle = P.goldDark;
  fillSpaced(ctx, 'CRUMB', 4, 4, 4);
  ctx.fillStyle = P.tin;
  fillSpaced(ctx, 'CRUMB', 0, 0, 4);
  ctx.fillStyle = P.jam;
  ctx.font = `21px ${DISPLAY_FONT}`;
  fillSpaced(ctx, 'ASSORTED CONSENT', 0, 60, 5);
  ctx.fillStyle = P.gold;
  diamond(ctx, -150, 60, 5);
  diamond(ctx, 150, 60, 5);
  ctx.restore();
}

/** Round "EST. 1994" seal with laurel leaves (the year cookies were invented). */
function drawCrest(ctx, cx, cy, P) {
  ctx.save();
  ctx.translate(cx, cy);
  // laurels
  ctx.fillStyle = P.gold;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + side * (0.35 + i * 0.36);
      ctx.save();
      ctx.translate(Math.cos(a) * 98, Math.sin(a) * 98);
      ctx.rotate(a + side * 0.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.fillStyle = P.gold; circle(ctx, 0, 0, 80); ctx.fill();
  ctx.fillStyle = P.goldDark; circle(ctx, 0, 0, 74); ctx.fill();
  ctx.fillStyle = P.tinDark; circle(ctx, 0, 0, 70); ctx.fill();
  ctx.strokeStyle = P.gold; ctx.lineWidth = 2; circle(ctx, 0, 0, 62); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = P.goldLight;
  ctx.font = `17px ${DISPLAY_FONT}`;
  fillSpaced(ctx, 'EST.', 0, -28, 3);
  ctx.fillStyle = P.gold;
  ctx.font = `36px ${DISPLAY_FONT}`;
  fillSpaced(ctx, '1994', 0, 6, 2);
  ctx.fillStyle = P.goldLight;
  ctx.font = `12px ${DISPLAY_FONT}`;
  fillSpaced(ctx, 'DIAL-UP', 0, 36, 2);
  ctx.restore();
}

/** Body label: wraps once around the cylinder, repeats its design twice. */
function drawBodyLabel(ctx, W, H, P) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, P.tinDark);
  g.addColorStop(0.2, P.tin);
  g.addColorStop(0.5, P.tinLight);
  g.addColorStop(0.8, P.tin);
  g.addColorStop(1, P.tinDark);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // the lighter mid band is subtle: re-flatten most of it toward tin blue
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = P.tin;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  drawMotifPattern(ctx, 0, 60, W, H - 56, P);

  drawScallopBand(ctx, W, P);
  ctx.save();
  ctx.translate(0, H);
  ctx.scale(1, -1);
  drawScallopBand(ctx, W, P);
  ctx.restore();

  const tile = W / 2;
  const cy = H / 2;
  for (let k = 0; k < 2; k++) {
    const cx = tile * (k + 0.5);
    // gold connecting rules with diamonds between seal and cartouche
    ctx.fillStyle = P.gold;
    for (const [a, b] of [[cx - tile / 2 + 112, cx - 286], [cx + 286, cx + tile / 2 - 112]]) {
      ctx.fillRect(a, cy - 6, b - a, 2);
      ctx.fillRect(a, cy + 4, b - a, 2);
      diamond(ctx, (a + b) / 2, cy, 11);
      ctx.fillStyle = P.goldLight;
      diamond(ctx, (a + b) / 2, cy, 4);
      ctx.fillStyle = P.gold;
      circle(ctx, (a + b) / 2 - 28, cy, 3.5); ctx.fill();
      circle(ctx, (a + b) / 2 + 28, cy, 3.5); ctx.fill();
    }
    drawCartouche(ctx, cx, cy, P);
  }
  // seals sit on the tile seams (x=0 and x=W wrap into one)
  for (let k = 0; k <= 2; k++) drawCrest(ctx, tile * k, cy, P);
}

/** Lid top: rosette, ring of text, wordmark plaque, jam ribbon. */
function drawLidTop(ctx, S, P) {
  const c = S / 2;
  const g = ctx.createRadialGradient(c, c - 80, 40, c, c, c);
  g.addColorStop(0, P.tinLight);
  g.addColorStop(0.55, P.tin);
  g.addColorStop(1, P.tinDark);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  // outer gold bands and scallops
  ctx.strokeStyle = P.gold; ctx.lineWidth = 14; circle(ctx, c, c, 503); ctx.stroke();
  ctx.strokeStyle = P.goldDark; ctx.lineWidth = 3; circle(ctx, c, c, 494); ctx.stroke();
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    ctx.fillStyle = P.gold;
    circle(ctx, c + Math.cos(a) * 482, c + Math.sin(a) * 482, 9.5); ctx.fill();
    ctx.fillStyle = P.tinDark;
    circle(ctx, c + Math.cos(a) * 484, c + Math.sin(a) * 484, 3); ctx.fill();
  }
  ctx.strokeStyle = P.gold; ctx.lineWidth = 2; circle(ctx, c, c, 464); ctx.stroke();

  // ring of text
  ctx.fillStyle = P.goldLight;
  ctx.font = `34px ${DISPLAY_FONT}`;
  fillArcText(ctx, 'ASSORTED CONSENT · BAKED IN YOUR BROWSER · ACCEPT ALL · ', c, c, 428);

  ctx.strokeStyle = P.gold; ctx.lineWidth = 7; circle(ctx, c, c, 392); ctx.stroke();
  ctx.lineWidth = 2; circle(ctx, c, c, 380); ctx.stroke();

  // motif wallpaper between the rings and the rosette
  ctx.save();
  circle(ctx, c, c, 376);
  ctx.clip();
  drawMotifPattern(ctx, 0, 0, S, S, P);
  ctx.restore();

  // rosette petals
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const big = i % 2 === 0;
    ctx.save();
    ctx.translate(c + Math.cos(a) * (big ? 296 : 284), c + Math.sin(a) * (big ? 296 : 284));
    ctx.rotate(a);
    ctx.fillStyle = big ? P.gold : P.goldLight;
    ctx.beginPath();
    ctx.ellipse(0, 0, big ? 62 : 44, big ? 19 : 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = P.goldDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-40, 0); ctx.lineTo(40, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = P.goldDark; circle(ctx, c, c, 246); ctx.fill();
  ctx.fillStyle = P.tinDark; circle(ctx, c, c, 240); ctx.fill();
  ctx.strokeStyle = P.gold; ctx.lineWidth = 3; circle(ctx, c, c, 228); ctx.stroke();

  // wordmark plaque
  const py = c - 18;
  ctx.fillStyle = P.gold;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    circle(ctx, c + Math.cos(a) * 214, py + Math.sin(a) * 92, 7); ctx.fill();
  }
  ctx.fillStyle = P.gold; ctx.beginPath(); ctx.ellipse(c, py, 212, 90, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = P.paper; ctx.beginPath(); ctx.ellipse(c, py, 202, 80, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = P.gold; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(c, py, 192, 70, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `96px ${DISPLAY_FONT}`;
  ctx.fillStyle = P.goldDark;
  fillSpaced(ctx, 'CRUMB', c + 4, py + 6, 3);
  ctx.fillStyle = P.tin;
  fillSpaced(ctx, 'CRUMB', c, py + 2, 3);

  // jam ribbon with notched tails
  const ry = c + 104;
  ctx.fillStyle = P.jam;
  ctx.beginPath();
  ctx.moveTo(c - 190, ry - 24);
  ctx.lineTo(c + 190, ry - 24);
  ctx.lineTo(c + 172, ry);
  ctx.lineTo(c + 190, ry + 24);
  ctx.lineTo(c - 190, ry + 24);
  ctx.lineTo(c - 172, ry);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = P.goldLight; ctx.lineWidth = 2;
  ctx.strokeRect(c - 160, ry - 18, 320, 36);
  ctx.fillStyle = P.paper;
  ctx.font = `19px ${DISPLAY_FONT}`;
  fillSpaced(ctx, 'ESCAPE THE INTERNET', c, ry + 1, 3);
}

/** Thin band for the lid skirt: rules and a row of dots and diamonds. */
function drawLidBand(ctx, W, H, P) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, P.tinDark);
  g.addColorStop(0.5, P.tin);
  g.addColorStop(1, P.tinDark);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = P.gold;
  ctx.fillRect(0, 6, W, 4);
  ctx.fillRect(0, 13, W, 1.5);
  ctx.fillRect(0, H - 10, W, 4);
  ctx.fillRect(0, H - 14.5, W, 1.5);
  for (let x = 16, i = 0; x < W; x += 32, i++) {
    if (i % 2) {
      diamond(ctx, x, H / 2, 6);
    } else {
      circle(ctx, x, H / 2, 3.5);
      ctx.fill();
    }
  }
}

/* ------------------------------------------------------------------ */
/* Textures                                                            */
/* ------------------------------------------------------------------ */

/**
 * A colour + metalness texture pair from one drawing function. Returns a
 * redraw() so text can be repainted once the web font has loaded.
 */
function makeLithoPair(w, h, draw, aniso) {
  const colorCanvas = makeCanvas(w, h);
  const metalCanvas = makeCanvas(w, h);
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  const metalnessMap = new THREE.CanvasTexture(metalCanvas);
  metalnessMap.anisotropy = aniso;
  const redraw = () => {
    draw(colorCanvas.getContext('2d'), COLOR);
    draw(metalCanvas.getContext('2d'), METAL);
    map.needsUpdate = true;
    metalnessMap.needsUpdate = true;
  };
  redraw();
  return { map, metalnessMap, redraw };
}

/** Soft radial blob used as a fake contact shadow. */
function makeShadowTexture() {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(6, 12, 40, 0.62)');
  g.addColorStop(0.45, 'rgba(6, 12, 40, 0.36)');
  g.addColorStop(0.75, 'rgba(6, 12, 40, 0.1)');
  g.addColorStop(1, 'rgba(6, 12, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Speckled dough texture: toasted flecks and sugar glints. */
function makeDoughTexture() {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(7);
  for (let i = 0; i < 900; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 0.4 + rand() * 1.6;
    ctx.fillStyle = rand() < 0.7 ? `rgba(150, 88, 30, ${0.12 + rand() * 0.22})` : `rgba(255, 246, 225, ${0.4 + rand() * 0.4})`;
    circle(ctx, x, y, r);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

/* ------------------------------------------------------------------ */
/* Materials (one set per mount so dispose() is self-contained)        */
/* ------------------------------------------------------------------ */

function makeMaterials() {
  const dough = makeDoughTexture();
  const shadowTex = makeShadowTexture();
  return {
    dough,
    shadowTex,
    gold: new THREE.MeshStandardMaterial({ color: C.gold, metalness: 1, roughness: 0.24 }),
    goldLacquer: new THREE.MeshStandardMaterial({ color: '#d9b25e', metalness: 0.9, roughness: 0.34, side: THREE.BackSide }),
    goldLacquerFront: new THREE.MeshStandardMaterial({ color: '#d9b25e', metalness: 0.9, roughness: 0.34 }),
    tinMetal: new THREE.MeshPhysicalMaterial({ color: C.tinDark, metalness: 0.6, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2 }),
    paper: new THREE.MeshStandardMaterial({ color: '#e9ecf4', roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.6 }),
    glassine: new THREE.MeshStandardMaterial({ color: '#b9c3e0', roughness: 0.5, envMapIntensity: 0.5 }),
    cookie: new THREE.MeshStandardMaterial({
      color: '#f2d3a2', vertexColors: true, map: dough, bumpMap: dough, bumpScale: 1.2, roughness: 0.74, envMapIntensity: 0.7,
    }),
    sugar: new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.2, metalness: 0 }),
    dock: new THREE.MeshStandardMaterial({ color: '#8a5320', roughness: 0.9 }),
    face: new THREE.MeshStandardMaterial({ color: '#2a1709', roughness: 0.45 }),
    glint: new THREE.MeshBasicMaterial({ color: '#fff8ea' }),
    jam: new THREE.MeshPhysicalMaterial({ color: C.jam, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
    shadow: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  };
}

/* ------------------------------------------------------------------ */
/* Geometry builders                                                   */
/* ------------------------------------------------------------------ */

/** Paint vertex colours from a function of position. */
function colorize(geo, fn) {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    fn(pos.getX(i), pos.getY(i), pos.getZ(i), col);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

const COL_BISCUIT = new THREE.Color(C.biscuit);
const COL_EDGE = new THREE.Color(C.biscuitEdge);
const COL_LIGHT = new THREE.Color(C.biscuitLight);

/** Baked shading: browned edges and bottom, pale golden tops. */
function bakeColor(t, jitter, out) {
  out.copy(COL_EDGE).lerp(COL_BISCUIT, smoothstep(0.05, 0.55, t));
  out.lerp(COL_LIGHT, smoothstep(0.6, 1.0, t) * 0.85);
  out.multiplyScalar(1 + jitter * 0.06);
  return out;
}

/** Fluted paper cup: alternating vertex radii, flat-shaded pleats. */
function makeCupGeometry(r, h) {
  const N = 56;
  const geo = new THREE.CylinderGeometry(r, r * 0.8, h, N, 3, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const idx = i % (N + 1);
    const ty = (pos.getY(i) + h / 2) / h; // 0 bottom, 1 top
    const amp = 0.015 + 0.05 * ty;
    const k = (idx % 2 === 0 ? 1 + amp : 1 - amp) * (1 + 0.05 * ty * ty);
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k);
    pos.setY(i, pos.getY(i) + h / 2);
  }
  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  return flat;
}

function makeCup(r, h, mats) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(makeCupGeometry(r, h), mats.paper));
  const base = new THREE.Mesh(new THREE.CircleGeometry(r * 0.8, 40), mats.paper);
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.002;
  group.add(base);
  return group;
}

/** Puffy round cookie profile; returns geometry and a top-height lookup. */
function makeRoundCookieGeometry(R, t, segs = 56) {
  const top = [[0, t], [0.35 * R, 0.99 * t], [0.7 * R, 0.95 * t], [0.88 * R, 0.86 * t], [0.97 * R, 0.68 * t], [R, 0.45 * t]];
  const pts = [[0, 0], [0.8 * R, 0], [0.92 * R, 0.04 * t], [0.985 * R, 0.2 * t], ...top.slice().reverse()]
    .map(([x, y]) => new THREE.Vector2(x, y));
  // LatheGeometry wants a point at x=0 only at the ends.
  const geo = new THREE.LatheGeometry(pts, segs);
  // hand-made unevenness
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = wobble(x * 18, y * 18, z * 18);
    const rr = Math.hypot(x, z);
    if (rr > 0.0001) {
      const k = 1 + n * 0.018;
      pos.setX(i, x * k);
      pos.setZ(i, z * k);
    }
    pos.setY(i, y * (1 + n * 0.05));
  }
  geo.computeVertexNormals();
  colorize(geo, (x, y, z, col) => {
    const rr = Math.hypot(x, z) / R;
    const tt = clamp((y / t) * 0.6 + (1 - rr) * 0.55, 0, 1);
    bakeColor(tt, wobble(x * 40, y * 40, z * 40), col);
  });
  const topY = (r) => {
    for (let i = 1; i < top.length; i++) {
      if (r <= top[i][0]) {
        const f = (r - top[i - 1][0]) / (top[i][0] - top[i - 1][0]);
        return lerp(top[i - 1][1], top[i][1], f);
      }
    }
    return top[top.length - 1][1];
  };
  return { geo, topY };
}

/** Ring cookie (optionally piped with twisted ridges) dusted with sugar. */
function makeRingCookie(mats, rand, { R = 0.15, r = 0.052, ridges = 0, sugar = 36 } = {}) {
  const geo = new THREE.TorusGeometry(R, r, 14, 64);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const th = Math.atan2(y, x);
    const cx = Math.cos(th) * R, cy = Math.sin(th) * R;
    const dx = x - cx, dy = y - cy;
    const radial = dx * Math.cos(th) + dy * Math.sin(th);
    const phi = Math.atan2(z, radial);
    let d = ridges ? 0.13 * Math.sin(th * ridges + phi * 2) : 0;
    d += 0.05 * wobble(x * 30, y * 30, z * 30);
    pos.setXYZ(i, cx + dx * (1 + d), cy + dy * (1 + d), z * (1 + d));
  }
  geo.rotateX(-Math.PI / 2);
  geo.scale(1, 0.72, 1);
  geo.translate(0, r * 0.72, 0);
  geo.computeVertexNormals();
  const hTot = r * 2 * 0.72;
  colorize(geo, (x, y, z, col) => bakeColor(y / hTot, wobble(x * 50, y * 50, z * 50), col));
  const mesh = new THREE.Mesh(geo, mats.cookie);

  // sugar crystals scattered over the top of the ring
  const sugarMesh = new THREE.InstancedMesh(mats.sugarGeo, mats.sugar, sugar);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < sugar; i++) {
    const th = rand() * Math.PI * 2;
    const phi = (rand() - 0.5) * 2.0; // angle from straight up on the tube
    const rad = R + Math.sin(phi) * r;
    dummy.position.set(Math.cos(th) * rad, r * 0.72 + Math.cos(phi) * r * 0.72 + 0.002, Math.sin(th) * rad);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.setScalar(0.006 + rand() * 0.007);
    dummy.updateMatrix();
    sugarMesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.add(sugarMesh);
  return mesh;
}

/** A pretzel is a trefoil knot seen from above, flattened a lot. */
class PretzelCurve extends THREE.Curve {
  constructor(s) {
    super();
    this.s = s;
  }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * Math.PI * 2;
    const x = Math.sin(a) + 2 * Math.sin(2 * a);
    const y = Math.cos(a) - 2 * Math.cos(2 * a);
    const z = -Math.sin(3 * a);
    return target.set(x * this.s, z * this.s * 0.38, y * this.s);
  }
}

function makePretzelCookie(mats, rand) {
  const s = 0.062;
  const tube = 0.029;
  const curve = new PretzelCurve(s);
  const geo = new THREE.TubeGeometry(curve, 180, tube, 10, true);
  geo.translate(0, tube + s * 0.38, s * 0.5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const n = wobble(pos.getX(i) * 40, pos.getY(i) * 40, pos.getZ(i) * 40);
    pos.setY(i, pos.getY(i) * (1 + n * 0.04));
  }
  geo.computeVertexNormals();
  const hTot = 2 * tube + 2 * s * 0.38;
  colorize(geo, (x, y, z, col) => bakeColor(y / hTot, wobble(x * 50, y * 50, z * 50), col));
  const mesh = new THREE.Mesh(geo, mats.cookie);

  const n = 46;
  const sugarMesh = new THREE.InstancedMesh(mats.sugarGeo, mats.sugar, n);
  const dummy = new THREE.Object3D();
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    curve.getPoint(rand(), p);
    dummy.position.set(p.x + (rand() - 0.5) * tube, p.y + tube + s * 0.38 + tube * 0.95, p.z + s * 0.5 + (rand() - 0.5) * tube);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.setScalar(0.007 + rand() * 0.007);
    dummy.updateMatrix();
    sugarMesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.add(sugarMesh);
  return mesh;
}

/** Round docked biscuit; optional jam thumbprint in the middle. */
function makeDockedCookie(mats, rand, { R = 0.19, t = 0.058, jam = false } = {}) {
  const { geo, topY } = makeRoundCookieGeometry(R, t);
  const mesh = new THREE.Mesh(geo, mats.cookie);
  const holes = jam ? 8 : 9;
  const docks = new THREE.InstancedMesh(mats.dockGeo, mats.dock, holes);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < holes; i++) {
    const a = (i / holes) * Math.PI * 2 + rand() * 0.2;
    const rr = jam ? R * 0.66 : i === 0 ? 0 : R * (i % 2 ? 0.58 : 0.42);
    const ang = jam ? a : (i / (holes - 1)) * Math.PI * 2;
    const x = Math.cos(ang) * rr, z = Math.sin(ang) * rr;
    dummy.position.set(x, topY(rr) - 0.002, z);
    dummy.rotation.set(0, rand() * 3, 0);
    dummy.scale.set(0.012, 0.006, 0.012);
    dummy.updateMatrix();
    docks.setMatrixAt(i, dummy.matrix);
  }
  mesh.add(docks);
  if (jam) {
    const blob = new THREE.Mesh(mats.jamGeo, mats.jam);
    blob.scale.set(R * 0.42, R * 0.17, R * 0.42);
    blob.position.y = topY(0) - 0.004;
    mesh.add(blob);
  }
  return mesh;
}

/** A small arched tube on a cookie top (smirks and eyebrows). */
function faceStroke(points, radius, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const geo = new THREE.TubeGeometry(curve, 24, radius, 6, false);
  return new THREE.Mesh(geo, mat);
}

/**
 * CRUMB: a big round butter cookie with two docking-hole eyes, a smug
 * raised brow and a lopsided smirk. The face points at local -Z/up, so
 * a positive X tilt shows it to a camera sitting on +Z.
 */
function makeCrumb(mats, rand) {
  const R = 0.27;
  const t = 0.085;
  const group = new THREE.Group();
  const { geo, topY } = makeRoundCookieGeometry(R, t, 64);
  const body = new THREE.Mesh(geo, mats.cookie);
  group.add(body);

  const yAt = (x, z) => topY(Math.hypot(x, z));

  // docking-hole eyes, slightly oval and sunk into the dough
  for (const ex of [-0.088, 0.088]) {
    const ez = -0.035;
    const eye = new THREE.Mesh(mats.eyeGeo, mats.face);
    eye.scale.set(0.036, 0.02, 0.046);
    eye.position.set(ex, yAt(ex, ez) - 0.006, ez);
    group.add(eye);
    const glint = new THREE.Mesh(mats.eyeGeo, mats.glint);
    glint.scale.setScalar(0.009);
    glint.position.set(ex - 0.01, yAt(ex, ez) + 0.006, ez - 0.016);
    group.add(glint);
  }
  // brows: right one cocked up, left one flat and low (smug)
  const by = (x, z) => yAt(x, z) - 0.001;
  group.add(faceStroke([[0.052, by(0.05, -0.105), -0.108], [0.092, by(0.09, -0.135), -0.132], [0.132, by(0.13, -0.11), -0.112]], 0.0085, mats.face));
  group.add(faceStroke([[-0.128, by(-0.13, -0.095), -0.094], [-0.09, by(-0.09, -0.1), -0.099], [-0.05, by(-0.05, -0.09), -0.09]], 0.0085, mats.face));
  // lopsided smirk, the right corner pulled up
  const smirk = [[-0.085, 0.085], [-0.03, 0.108], [0.04, 0.104], [0.1, 0.07], [0.118, 0.05]];
  group.add(faceStroke(smirk.map(([x, z]) => [x, yAt(x, z) - 0.001, z]), 0.011, mats.face));
  // ring of docking holes near the rim
  const holes = 12;
  const docks = new THREE.InstancedMesh(mats.dockGeo, mats.dock, holes);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < holes; i++) {
    const a = (i / holes) * Math.PI * 2 + 0.13;
    const rr = R * 0.8;
    dummy.position.set(Math.cos(a) * rr, topY(rr) - 0.002, Math.sin(a) * rr);
    dummy.rotation.set(0, rand() * 3, 0);
    dummy.scale.set(0.011, 0.005, 0.011);
    dummy.updateMatrix();
    docks.setMatrixAt(i, dummy.matrix);
  }
  group.add(docks);

  // cracks (win scene only): jagged dark lines that grow from the centre
  const cracks = new THREE.Group();
  const crackPaths = [
    [[0, 0], [0.04, -0.05], [0.03, -0.11], [0.08, -0.17], [0.07, -0.25]],
    [[0, 0], [-0.06, 0.02], [-0.1, 0.07], [-0.17, 0.06], [-0.25, 0.1]],
    [[0, 0], [0.05, 0.04], [0.13, 0.03], [0.17, 0.1], [0.24, 0.12]],
    [[-0.1, 0.07], [-0.12, 0.14], [-0.09, 0.2]],
  ];
  for (const path of crackPaths) {
    const pts = path.map(([x, z]) => new THREE.Vector3(x, yAt(x, z) + 0.002, z));
    const geoC = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1), 24, 0.006, 5, false);
    cracks.add(new THREE.Mesh(geoC, mats.face));
  }
  cracks.visible = false;
  group.add(cracks);

  group.userData = { R, t, cracks };
  return group;
}

/* ------------------------------------------------------------------ */
/* The tin                                                             */
/* ------------------------------------------------------------------ */

/**
 * Builds the complete tin. Returns the pieces animations need.
 * withCookies=false gives the empty tin of the win scene (cups only).
 */
function buildTin(mats, aniso, { withCookies = true, withCrumb = true, lidArtYaw = 0 } = {}) {
  const rand = mulberry32(1994);
  const tin = new THREE.Group();
  const redraws = [];

  // shared small geometries
  mats.sugarGeo = new THREE.OctahedronGeometry(1, 0);
  mats.dockGeo = new THREE.SphereGeometry(1, 10, 6);
  mats.eyeGeo = new THREE.SphereGeometry(1, 16, 10);
  mats.jamGeo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);

  // body with the wrap-around label
  const label = makeLithoPair(2560, 368, (ctx, P) => drawBodyLabel(ctx, 2560, 368, P), aniso);
  redraws.push(label.redraw);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: label.map, metalnessMap: label.metalnessMap, metalness: 1, roughness: 0.3,
    clearcoat: 0.8, clearcoatRoughness: 0.16,
  });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(TIN_R, TIN_R, TIN_H, 128, 1, true), bodyMat);
  body.position.y = TIN_H / 2;
  tin.add(body);

  // rolled beads top and bottom
  const bottomBead = new THREE.Mesh(new THREE.TorusGeometry(TIN_R + 0.004, 0.028, 12, 128), mats.tinMetal);
  bottomBead.rotation.x = Math.PI / 2;
  bottomBead.position.y = 0.028;
  tin.add(bottomBead);
  const topBead = new THREE.Mesh(new THREE.TorusGeometry(TIN_R - 0.006, 0.02, 10, 128), mats.gold);
  topBead.rotation.x = Math.PI / 2;
  topBead.position.y = TIN_H;
  tin.add(topBead);

  // gold-lacquered inside wall and the glassine paper insert
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(TIN_R - 0.014, TIN_R - 0.014, TIN_H - 0.02, 96, 1, true), mats.goldLacquer);
  inner.position.y = TIN_H / 2;
  tin.add(inner);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(TIN_R - 0.014, 64), mats.glassine);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  tin.add(floor);

  // interior: paper cups, cookies and CRUMB
  const interior = new THREE.Group();
  interior.position.y = FLOOR_Y;
  tin.add(interior);

  const centerCup = makeCup(0.34, 0.13, mats);
  interior.add(centerCup);

  const makers = [
    () => makeRingCookie(mats, rand, { ridges: 16 }),
    () => makePretzelCookie(mats, rand),
    () => makeDockedCookie(mats, rand, { jam: true }),
    () => makeRingCookie(mats, rand, { R: 0.14, r: 0.056, sugar: 60 }),
    () => makeDockedCookie(mats, rand),
    () => makePretzelCookie(mats, rand),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const cup = makeCup(0.25, 0.11, mats);
    cup.position.set(Math.cos(a) * 0.63, 0, Math.sin(a) * 0.63);
    cup.rotation.y = rand() * Math.PI;
    interior.add(cup);
    if (withCookies) {
      const shadow = new THREE.Mesh(mats.shadowGeo || (mats.shadowGeo = new THREE.PlaneGeometry(1, 1)), mats.shadow);
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.setScalar(0.42);
      shadow.position.y = 0.004;
      cup.add(shadow);
      const cookie = makers[i]();
      cookie.position.y = 0.014;
      cookie.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
      cup.add(cookie);
    }
  }

  // CRUMB sits in the centre cup inside a yaw pivot that counter-rotates
  // against the tin, so it keeps facing whoever is looking.
  const crumbYaw = new THREE.Group();
  interior.add(crumbYaw);
  let crumb = null;
  if (withCrumb) {
    const shadow = new THREE.Mesh(mats.shadowGeo || (mats.shadowGeo = new THREE.PlaneGeometry(1, 1)), mats.shadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.setScalar(0.6);
    shadow.position.y = 0.004;
    centerCup.add(shadow);
    crumb = makeCrumb(mats, rand);
    crumb.position.y = 0.02;
    crumb.rotation.x = 0.3;
    crumbYaw.add(crumb);
  }

  // lid
  const lid = new THREE.Group();
  lid.position.y = TIN_H;
  const lidTop = makeLithoPair(1024, 1024, (ctx, P) => drawLidTop(ctx, 1024, P), aniso);
  const lidBand = makeLithoPair(2048, 72, (ctx, P) => drawLidBand(ctx, 2048, 72, P), aniso);
  redraws.push(lidTop.redraw, lidBand.redraw);
  const lidTopMat = new THREE.MeshPhysicalMaterial({
    map: lidTop.map, metalnessMap: lidTop.metalnessMap, metalness: 1, roughness: 0.28,
    clearcoat: 0.8, clearcoatRoughness: 0.14,
  });
  const lidBandMat = new THREE.MeshPhysicalMaterial({
    map: lidBand.map, metalnessMap: lidBand.metalnessMap, metalness: 1, roughness: 0.3,
    clearcoat: 0.8, clearcoatRoughness: 0.16,
  });
  const top = new THREE.Mesh(new THREE.CircleGeometry(LID_R, 96), lidTopMat);
  top.rotation.x = -Math.PI / 2;
  top.rotation.z = lidArtYaw; // spin the artwork about the lid's axis
  top.position.y = 0.04;
  lid.add(top);
  const under = new THREE.Mesh(new THREE.CircleGeometry(LID_R - 0.005, 64), mats.goldLacquerFront);
  under.rotation.x = Math.PI / 2;
  under.position.y = 0.036;
  lid.add(under);
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(LID_R, LID_R, LID_H, 128, 1, true), lidBandMat);
  skirt.position.y = 0.04 - LID_H / 2;
  lid.add(skirt);
  const skirtIn = new THREE.Mesh(new THREE.CylinderGeometry(LID_R - 0.005, LID_R - 0.005, LID_H, 96, 1, true), mats.goldLacquer);
  skirtIn.position.y = skirt.position.y;
  lid.add(skirtIn);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(LID_R - 0.012, 0.03, 14, 128), mats.gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.04;
  lid.add(rim);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(LID_R + 0.002, 0.016, 10, 128), mats.tinMetal);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.04 - LID_H;
  lid.add(lip);
  tin.add(lid);

  // invisible proxy for cheap pointer hit tests
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(LID_R + 0.03, LID_R + 0.03, TIN_H + 0.3, 16), mats.shadow);
  hit.position.y = (TIN_H + 0.3) / 2;
  hit.visible = false;
  tin.add(hit);

  return { tin, lid, interior, crumbYaw, crumb, hit, redraws };
}

/** Contact shadow plane, sized in world units. */
function makeContactShadow(mats, size) {
  const plane = new THREE.Mesh(mats.shadowGeo || (mats.shadowGeo = new THREE.PlaneGeometry(1, 1)), mats.shadow);
  plane.rotation.x = -Math.PI / 2;
  plane.scale.setScalar(size);
  plane.position.y = 0.002;
  plane.renderOrder = -1;
  return plane;
}

/** World pose of the lid once it has been taken off: propped up behind
    the tin on the left, art facing the viewer. */
const LID_OFF_POS = new THREE.Vector3(-0.95, 1.0, -1.35);
const LID_OFF_QUAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.22, 0.42, 0.08, 'YXZ'));

/* ------------------------------------------------------------------ */
/* Stage: renderer, lights, environment, sizing, loop, disposal        */
/* ------------------------------------------------------------------ */

export function webglAvailable() {
  try {
    if (typeof window === 'undefined' || !window.WebGLRenderingContext) return false;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function fallback(container, extra = {}) {
  try {
    container?.classList?.add('scene3d--fallback');
  } catch { /* ignore */ }
  return { dispose() {}, ...extra };
}

/**
 * Creates the renderer and render loop for one container.
 * update(dt) returns true while it wants more frames; otherwise the
 * stage sleeps until invalidate() is called.
 */
function createStage(container, { fov = 32 } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'pan-y';
  canvas.setAttribute('aria-hidden', 'true');
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 50);

  // image-based lighting for believable metal
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  room.dispose?.();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;

  // warm, soft lighting
  scene.add(new THREE.HemisphereLight(0xfff2dc, 0x1d3a8f, 0.7));
  const key = new THREE.DirectionalLight(0xffe6c0, 2.3);
  key.position.set(-3, 5, 4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xc6d4ff, 0.55);
  fill.position.set(4, 2, 2.5);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xfff0d0, 1.3);
  rim.position.set(1.5, 3, -4);
  scene.add(rim);

  const state = {
    disposed: false,
    raf: 0,
    last: 0,
    docVisible: !document.hidden,
    inView: true,
    width: 1,
    height: 1,
    update: () => false,
    onResize: () => {},
  };

  const isShown = () => container.offsetParent !== null || container.getClientRects().length > 0;
  const canRun = () => !state.disposed && state.docVisible && state.inView && isShown();

  function frame(now) {
    state.raf = 0;
    if (!canRun()) return;
    const dt = clamp((now - state.last) / 1000, 0, 1 / 20);
    state.last = now;
    let more = false;
    try {
      more = state.update(dt);
      renderer.render(scene, camera);
    } catch (err) {
      console.warn('[scene3d] render failed', err);
      return;
    }
    if (more) state.raf = requestAnimationFrame(frame);
  }

  function invalidate() {
    if (state.raf || !canRun()) return;
    state.last = performance.now();
    state.raf = requestAnimationFrame(frame);
  }

  function resize() {
    const w = Math.max(1, Math.round(container.clientWidth || 300));
    const h = Math.max(1, Math.round(container.clientHeight || 300));
    if (w === state.width && h === state.height) return;
    state.width = w;
    state.height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    state.onResize(w, h);
    invalidate();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); invalidate(); }) : null;
  ro?.observe(container);
  const io = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((entries) => {
      for (const e of entries) state.inView = e.isIntersecting;
      invalidate();
    })
    : null;
  io?.observe(container);
  const onVis = () => {
    state.docVisible = !document.hidden;
    invalidate();
  };
  document.addEventListener('visibilitychange', onVis);
  const onWinResize = () => resize();
  if (!ro) window.addEventListener('resize', onWinResize);

  const extraDisposables = new Set();

  function dispose() {
    if (state.disposed) return;
    state.disposed = true;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    ro?.disconnect();
    io?.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', onWinResize);

    const geos = new Set();
    const mats = new Set();
    const texs = new Set();
    scene.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) [].concat(o.material).forEach((m) => mats.add(m));
      if (o.isInstancedMesh) o.dispose();
    });
    mats.forEach((m) => {
      for (const k of Object.keys(m)) {
        const v = m[k];
        if (v && v.isTexture) texs.add(v);
      }
      m.dispose();
    });
    geos.forEach((g) => g.dispose());
    texs.forEach((t) => t.dispose());
    extraDisposables.forEach((d) => d?.dispose?.());
    envRT.dispose();
    scene.clear();
    renderer.dispose();
    renderer.forceContextLoss?.();
    canvas.remove();
  }

  resize();

  return {
    renderer,
    scene,
    camera,
    canvas,
    state,
    invalidate,
    resize,
    dispose,
    track: (d) => extraDisposables.add(d),
    setUpdate(fn) { state.update = fn; },
    setOnResize(fn) { state.onResize = fn; fn(state.width, state.height); },
  };
}

/** Place the camera so a sphere of `radius` around `target` fills the view. */
function fitCamera(camera, target, radius, elevation, distanceScale = 1) {
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  const dist = (radius / Math.sin(Math.min(vFov, hFov) / 2)) * distanceScale;
  return new THREE.Vector3(0, Math.sin(elevation) * dist, Math.cos(elevation) * dist).add(target);
}

/* ------------------------------------------------------------------ */
/* Intro tin                                                           */
/* ------------------------------------------------------------------ */

export function mountIntroTin(container, { reducedMotion = false } = {}) {
  const noop = () => fallback(container, { openLid: () => Promise.resolve() });
  if (!container || !webglAvailable()) return noop();
  let stage;
  try {
    stage = createStage(container, { fov: 30 });
    container.classList.remove('scene3d--fallback');
    const { scene, camera, canvas, renderer } = stage;
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mats = makeMaterials();
    // The tin starts turned by START_YAW; spin the lid art back so the
    // wordmark reads straight on first paint.
    const START_YAW = -1.2;
    const built = buildTin(mats, aniso, { withCookies: true, withCrumb: true, lidArtYaw: -START_YAW });
    // resting pose once lifted off, with the art turned upright again
    const lidOffQuat = LID_OFF_QUAT.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), START_YAW));
    const { tin, lid, crumbYaw, crumb, hit } = built;
    scene.add(tin);
    const shadow = makeContactShadow(mats, 3.1);
    scene.add(shadow);

    // repaint the lithographs once the display font is in
    displayFontReady().then(() => {
      if (stage.state.disposed) return;
      built.redraws.forEach((r) => r());
      stage.invalidate();
    });

    // camera framing
    const target = new THREE.Vector3(0, 0.52, 0);
    const elevation = THREE.MathUtils.degToRad(27);
    const camBase = new THREE.Vector3();
    const camLook = target.clone();
    const radius = 1.34;

    // spin state
    let rotY = START_YAW; // a wordmark cartouche faces the viewer
    let angVel = 0;
    let time = 0;
    let dragging = false;
    let lastMoveT = 0;

    // peek animation (hover/tap): -1 = idle, otherwise seconds elapsed
    let peekT = -1;
    let lastPeekEnd = -10;
    const PEEK_DUR = 1.9;

    // lid opening
    let opening = false;
    let openT = 0;
    let openResolve = null;
    let openPromise = null;
    const lidStartPos = new THREE.Vector3();
    const lidStartQuat = new THREE.Quaternion();
    const camOpenPos = new THREE.Vector3();
    const camOpenLook = new THREE.Vector3(0, FLOOR_Y + 0.05, 0);

    stage.setOnResize(() => {
      camBase.copy(fitCamera(camera, target, radius, elevation));
      if (!opening) {
        camera.position.copy(camBase);
        camera.lookAt(camLook);
      }
    });

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hitTest = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObject(hit, false).length > 0;
    };

    const startPeek = () => {
      if (reducedMotion || opening || peekT >= 0 || time - lastPeekEnd < 1.2) return;
      peekT = 0;
      stage.invalidate();
    };

    // pointer handling: only horizontal drags are captured so vertical
    // swipes keep scrolling the page on touch screens.
    let drag = null;
    let hovering = false;
    const setCursor = (c) => { canvas.style.cursor = c; };

    const onDown = (e) => {
      if (opening || (e.button !== undefined && e.button !== 0)) return;
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lastX: e.clientX, lastT: performance.now(), mode: 'pending' };
    };
    const onMove = (e) => {
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x0;
        const dy = e.clientY - drag.y0;
        if (drag.mode === 'pending') {
          if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
            drag.mode = 'drag';
            dragging = true;
            try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
            setCursor('grabbing');
          } else if (Math.abs(dy) > 8) {
            drag.mode = 'scroll';
          }
        }
        if (drag.mode === 'drag') {
          const now = performance.now();
          const step = (e.clientX - drag.lastX) * 0.0105;
          const dtm = Math.max((now - drag.lastT) / 1000, 0.008);
          rotY += step;
          angVel = lerp(angVel, step / dtm, 0.35);
          drag.lastX = e.clientX;
          drag.lastT = now;
          lastMoveT = now;
          stage.invalidate();
        }
        return;
      }
      if (e.pointerType === 'mouse' && !opening) {
        const over = hitTest(e.clientX, e.clientY);
        if (over !== hovering) {
          hovering = over;
          setCursor(over ? 'grab' : '');
          if (over) startPeek();
        }
      }
    };
    const onUp = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.mode === 'drag') {
        try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
        if (performance.now() - lastMoveT > 90 || reducedMotion) angVel = 0;
      } else if (drag.mode === 'pending' && hitTest(e.clientX, e.clientY)) {
        startPeek();
      }
      dragging = false;
      drag = null;
      setCursor(hovering ? 'grab' : '');
      stage.invalidate();
    };
    const onCancel = () => {
      dragging = false;
      drag = null;
    };
    const onLeave = () => {
      hovering = false;
      if (!dragging) setCursor('');
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('pointerleave', onLeave);

    // reusable temporaries
    const tiltAxis = new THREE.Vector3();
    const fwd = new THREE.Vector3();
    const hinge = new THREE.Vector3();
    const qTilt = new THREE.Quaternion();

    /** Lid pose while closed or peeking, in tin space. */
    function poseLidClosed() {
      let lift = 0;
      let tilt = 0;
      let jiggle = 0;
      let crumbLift = 0;
      if (peekT >= 0) {
        const t = peekT;
        if (t < 0.35) {
          const k = 1 - t / 0.35;
          jiggle = Math.sin(t * 70) * 0.035 * k;
          lift = Math.abs(Math.sin(t * 45)) * 0.018 * k;
        } else if (t < 0.7) {
          const k = easeOutCubic((t - 0.35) / 0.35);
          lift = 0.05 * k;
          tilt = 0.42 * k;
        } else if (t < 1.3) {
          lift = 0.05;
          tilt = 0.42 + Math.sin((t - 0.7) * 9) * 0.012;
        } else if (t < 1.62) {
          const k = 1 - easeInCubic((t - 1.3) / 0.32);
          lift = 0.05 * k;
          tilt = 0.42 * k;
        } else {
          const k = (t - 1.62) / (PEEK_DUR - 1.62);
          lift = Math.abs(Math.sin(k * Math.PI * 2)) * 0.02 * (1 - k);
        }
        crumbLift = smoothstep(0.45, 0.8, t) * (1 - smoothstep(1.15, 1.45, t));
      }
      // The lid hinges on its back edge (the side away from the camera), so
      // the front swings up like a clamshell whichever way the tin is turned.
      fwd.set(-Math.sin(rotY), 0, Math.cos(rotY)); // world +Z (to camera) in tin space
      tiltAxis.set(Math.cos(rotY), 0, Math.sin(rotY)); // world +X in tin space
      qTilt.setFromAxisAngle(tiltAxis, -tilt);
      hinge.set(-fwd.x * LID_R, TIN_H + 0.04, -fwd.z * LID_R);
      lid.position.set(0, TIN_H + lift, 0).sub(hinge).applyQuaternion(qTilt).add(hinge);
      lid.quaternion.copy(qTilt);
      lid.rotateZ(jiggle);
      if (crumb) {
        crumb.position.y = 0.02 + crumbLift * 0.26;
        crumb.rotation.x = 0.3 + crumbLift * 0.35;
        crumb.rotation.z = Math.sin(time * 6) * 0.05 * crumbLift;
      }
    }

    function update(dt) {
      time += dt;
      // spin
      if (!dragging) {
        if (reducedMotion) {
          angVel = 0;
        } else {
          rotY += angVel * dt;
          angVel *= Math.exp(-dt * 2.4);
          if (!opening) rotY += 0.2 * dt * (1 - smoothstep(0.3, 1.2, Math.abs(angVel)));
        }
      }
      if (opening) angVel *= Math.exp(-dt * 8);
      tin.rotation.y = rotY;
      // CRUMB counter-rotates so it keeps eye contact (with a little lag)
      const want = -rotY;
      crumbYaw.rotation.y = reducedMotion ? want : lerp(crumbYaw.rotation.y, want, 1 - Math.exp(-dt * 6));

      // idle float
      const bob = reducedMotion ? 0 : Math.sin(time * 1.4) * 0.03;
      tin.position.y = 0.035 + bob;
      shadow.scale.setScalar(3.1 - bob * 2.5);
      shadow.material.opacity = 0.95 - bob * 3;

      if (!opening) {
        if (peekT >= 0) {
          peekT += dt;
          if (peekT >= PEEK_DUR) {
            peekT = -1;
            lastPeekEnd = time;
          }
        }
        poseLidClosed();
      } else {
        // lid flies off to its propped-up resting pose
        openT = Math.min(1, openT + dt / 0.9);
        const k = easeOutCubic(openT);
        lid.position.lerpVectors(lidStartPos, LID_OFF_POS, k);
        lid.position.y += Math.sin(Math.PI * k) * 0.55;
        lid.quaternion.slerpQuaternions(lidStartQuat, lidOffQuat, k);
        // camera nudges toward CRUMB
        const ck = easeInOutSine(openT);
        camera.position.lerpVectors(camBase, camOpenPos, ck);
        camLook.lerpVectors(target, camOpenLook, ck);
        camera.lookAt(camLook);
        if (crumb) {
          crumb.position.y = lerp(crumb.position.y, 0.06, 1 - Math.exp(-dt * 6));
          crumb.rotation.x = lerp(crumb.rotation.x, 0.55, 1 - Math.exp(-dt * 6));
        }
        if (openT >= 1 && openResolve) {
          const r = openResolve;
          openResolve = null;
          r();
        }
      }
      if (reducedMotion) return dragging || (opening && openT < 1);
      return true;
    }
    stage.setUpdate(update);
    update(0);
    stage.invalidate();

    function beginOpen() {
      opening = true;
      peekT = -1;
      // detach the lid from the spinning tin, keeping its world pose
      tin.updateMatrixWorld(true);
      scene.attach(lid);
      lidStartPos.copy(lid.position);
      lidStartQuat.copy(lid.quaternion);
      const closer = fitCamera(camera, camOpenLook, radius, THREE.MathUtils.degToRad(40), 0.8);
      camOpenPos.copy(closer);
      setCursor('');
    }

    return {
      openLid() {
        if (openPromise) return openPromise;
        openPromise = new Promise((resolve) => {
          try {
            if (stage.state.disposed) return resolve();
            beginOpen();
            if (reducedMotion) {
              openT = 1;
              lid.position.copy(LID_OFF_POS);
              lid.quaternion.copy(lidOffQuat);
              camera.position.copy(camOpenPos);
              camLook.copy(camOpenLook);
              camera.lookAt(camLook);
              stage.invalidate();
              return resolve();
            }
            openT = 0;
            openResolve = resolve;
            stage.invalidate();
            // never leave the game hanging (e.g. tab hidden mid-animation)
            setTimeout(() => {
              if (openResolve) {
                openResolve = null;
                resolve();
              }
            }, 1600);
          } catch {
            resolve();
          }
        });
        return openPromise;
      },
      dispose() {
        try {
          canvas.removeEventListener('pointerdown', onDown);
          canvas.removeEventListener('pointermove', onMove);
          canvas.removeEventListener('pointerup', onUp);
          canvas.removeEventListener('pointercancel', onCancel);
          canvas.removeEventListener('pointerleave', onLeave);
          if (openResolve) {
            const r = openResolve;
            openResolve = null;
            r();
          }
          stage.dispose();
        } catch { /* ignore */ }
      },
    };
  } catch (err) {
    console.warn('[scene3d] intro tin unavailable', err);
    try { stage?.dispose(); } catch { /* ignore */ }
    return noop();
  }
}

/* ------------------------------------------------------------------ */
/* Win scene                                                           */
/* ------------------------------------------------------------------ */

/** Irregular crumb shape: an icosahedron with welded, jittered corners. */
function makeCrumbGeometry(detail, seed) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 0.62 + 0.75 * hash3(x * 3.1 + seed, y * 3.1, z * 3.1);
    pos.setXYZ(i, x * k, y * k * 0.75, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

export function mountWinScene(container, { reducedMotion = false } = {}) {
  const noop = () => fallback(container);
  if (!container || !webglAvailable()) return noop();
  let stage;
  try {
    stage = createStage(container, { fov: 30 });
    container.classList.remove('scene3d--fallback');
    const { scene, camera, renderer } = stage;
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mats = makeMaterials();
    const built = buildTin(mats, aniso, { withCookies: false, withCrumb: true });
    const { tin, lid, crumbYaw, crumb } = built;
    scene.add(tin);
    scene.add(makeContactShadow(mats, 3.1));

    // lid already off, propped up behind the tin
    scene.attach(lid);
    lid.position.copy(LID_OFF_POS);
    lid.position.y -= 0.035;
    lid.quaternion.copy(LID_OFF_QUAT);
    const lidShadow = makeContactShadow(mats, 2.2);
    lidShadow.position.set(LID_OFF_POS.x, 0.003, LID_OFF_POS.z + 0.1);
    lidShadow.scale.set(2.3, 1.2, 1);
    scene.add(lidShadow);

    displayFontReady().then(() => {
      if (stage.state.disposed) return;
      built.redraws.forEach((r) => r());
      stage.invalidate();
    });

    const target = new THREE.Vector3(-0.25, 0.95, 0);
    const elevation = THREE.MathUtils.degToRad(17);
    stage.setOnResize(() => {
      camera.position.copy(fitCamera(camera, target, 1.68, elevation));
      camera.lookAt(target);
    });

    tin.rotation.y = 1.3;
    crumbYaw.rotation.y = -tin.rotation.y;

    // crumb particles: three shape variants, per-instance biscuit tones
    const rand = mulberry32(42);
    const PER = reducedMotion ? 16 : 80;
    const crumbMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, map: mats.dough });
    const variants = [makeCrumbGeometry(0, 1.3), makeCrumbGeometry(0, 7.7), makeCrumbGeometry(1, 3.1)];
    const meshes = variants.map((g) => {
      const m = new THREE.InstancedMesh(g, crumbMat, PER);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
      return m;
    });
    const tones = [COL_BISCUIT, COL_LIGHT, COL_EDGE];
    const N = PER * meshes.length;
    const P = {
      pos: new Float32Array(N * 3),
      vel: new Float32Array(N * 3),
      rot: new Float32Array(N * 3),
      spin: new Float32Array(N * 3),
      scl: new Float32Array(N * 3),
    };
    const col = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const chunk = i % PER < 4;
      const s = chunk ? 0.055 + rand() * 0.035 : 0.016 + rand() * 0.032;
      P.scl[i * 3] = s * (0.8 + rand() * 0.4);
      P.scl[i * 3 + 1] = s * (0.8 + rand() * 0.4);
      P.scl[i * 3 + 2] = s * (0.8 + rand() * 0.4);
      col.copy(tones[Math.floor(rand() * 3)]).multiplyScalar(0.9 + rand() * 0.2);
      meshes[Math.floor(i / PER)].setColorAt(i % PER, col);
    }
    meshes.forEach((m) => { if (m.instanceColor) m.instanceColor.needsUpdate = true; });

    // gold foil flakes: slightly bent quads
    const FLAKES = reducedMotion ? 5 : 26;
    const flakeGeo = new THREE.PlaneGeometry(1, 1, 2, 2);
    flakeGeo.attributes.position.setZ(4, 0.18);
    flakeGeo.computeVertexNormals();
    const flakeMat = new THREE.MeshStandardMaterial({ color: C.goldLight, metalness: 1, roughness: 0.2, side: THREE.DoubleSide });
    const flakes = new THREE.InstancedMesh(flakeGeo, flakeMat, FLAKES);
    flakes.frustumCulled = false;
    scene.add(flakes);
    const F = {
      pos: new Float32Array(FLAKES * 3),
      vel: new Float32Array(FLAKES * 3),
      rot: new Float32Array(FLAKES * 3),
      spin: new Float32Array(FLAKES * 3),
      phase: new Float32Array(FLAKES),
    };

    const dummy = new THREE.Object3D();
    const writeCrumbs = () => {
      for (let i = 0; i < N; i++) {
        const j = i * 3;
        dummy.position.set(P.pos[j], P.pos[j + 1], P.pos[j + 2]);
        dummy.rotation.set(P.rot[j], P.rot[j + 1], P.rot[j + 2]);
        dummy.scale.set(P.scl[j], P.scl[j + 1], P.scl[j + 2]);
        dummy.updateMatrix();
        meshes[Math.floor(i / PER)].setMatrixAt(i % PER, dummy.matrix);
      }
      meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    };
    const writeFlakes = () => {
      for (let i = 0; i < FLAKES; i++) {
        const j = i * 3;
        dummy.position.set(F.pos[j], F.pos[j + 1], F.pos[j + 2]);
        dummy.rotation.set(F.rot[j], F.rot[j + 1], F.rot[j + 2]);
        dummy.scale.set(0.07, 0.05, 0.07);
        dummy.updateMatrix();
        flakes.setMatrixAt(i, dummy.matrix);
      }
      flakes.instanceMatrix.needsUpdate = true;
    };

    if (reducedMotion) {
      // still life: CRUMB already gone, a few crumbs resting around the tin
      crumb.visible = false;
      for (let i = 0; i < N; i++) {
        const j = i * 3;
        const inCup = i % 4 === 0;
        if (inCup) {
          const a = rand() * Math.PI * 2;
          const r = rand() * 0.2;
          // the tin is rotated; place relative to the centre cup in world space
          P.pos[j] = Math.cos(a) * r;
          P.pos[j + 1] = FLOOR_Y + 0.02 + P.scl[j + 1] * 0.5;
          P.pos[j + 2] = Math.sin(a) * r;
        } else {
          const a = -Math.PI * 0.15 + rand() * Math.PI * 1.1;
          const r = 1.12 + rand() * 0.7;
          P.pos[j] = Math.cos(a) * r;
          P.pos[j + 1] = P.scl[j + 1] * 0.5;
          P.pos[j + 2] = Math.sin(a) * r * 0.8 + 0.2;
        }
        P.rot[j] = rand() * 0.6;
        P.rot[j + 1] = rand() * 6;
        P.rot[j + 2] = rand() * 0.6;
      }
      for (let i = 0; i < FLAKES; i++) {
        const j = i * 3;
        const a = rand() * Math.PI;
        F.pos[j] = Math.cos(a) * (1.25 + rand() * 0.5);
        F.pos[j + 1] = 0.006;
        F.pos[j + 2] = Math.sin(a) * 1.2;
        F.rot[j] = -Math.PI / 2;
        F.rot[j + 2] = rand() * 6;
      }
      writeCrumbs();
      writeFlakes();
      stage.setUpdate(() => false);
      stage.invalidate();
      return { dispose() { try { stage.dispose(); } catch { /* ignore */ } } };
    }

    // animated version
    const hidden = () => {
      for (let i = 0; i < N; i++) P.pos[i * 3 + 1] = -100;
      for (let i = 0; i < FLAKES; i++) F.pos[i * 3 + 1] = -100;
    };
    hidden();
    writeCrumbs();
    writeFlakes();

    const flash = new THREE.PointLight(0xffd88a, 0, 4, 2);
    scene.add(flash);

    const GRAVITY = 7.5;
    const BURST_AT = 2.15;
    let time = 0;
    let burst = false;
    let crumbsAlive = 0;
    let spinSpeed = 0;
    const crumbWorld = new THREE.Vector3();
    const tmp = new THREE.Vector3();

    function doBurst() {
      burst = true;
      crumb.updateMatrixWorld(true);
      crumb.getWorldPosition(crumbWorld);
      const R = crumb.userData.R;
      for (let i = 0; i < N; i++) {
        const j = i * 3;
        // start somewhere inside the cookie disc
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * R;
        tmp.set(Math.cos(a) * r, rand() * crumb.userData.t, Math.sin(a) * r);
        crumb.localToWorld(tmp);
        P.pos[j] = tmp.x; P.pos[j + 1] = tmp.y; P.pos[j + 2] = tmp.z;
        // outward from the centre, mostly up and toward the viewer
        tmp.sub(crumbWorld).normalize();
        const sp = 0.9 + rand() * 2.2;
        P.vel[j] = tmp.x * sp + (rand() - 0.5) * 0.8;
        P.vel[j + 1] = 1.4 + rand() * 2.6;
        P.vel[j + 2] = tmp.z * sp + 0.5 + rand() * 0.6;
        P.rot[j] = rand() * 6; P.rot[j + 1] = rand() * 6; P.rot[j + 2] = rand() * 6;
        P.spin[j] = (rand() - 0.5) * 16; P.spin[j + 1] = (rand() - 0.5) * 16; P.spin[j + 2] = (rand() - 0.5) * 16;
      }
      crumbsAlive = N;
      for (let i = 0; i < FLAKES; i++) {
        const j = i * 3;
        const a = rand() * Math.PI * 2;
        F.pos[j] = crumbWorld.x + Math.cos(a) * 0.1;
        F.pos[j + 1] = crumbWorld.y + 0.05;
        F.pos[j + 2] = crumbWorld.z + Math.sin(a) * 0.1;
        F.vel[j] = Math.cos(a) * (0.8 + rand() * 1.6);
        F.vel[j + 1] = 1.6 + rand() * 2.2;
        F.vel[j + 2] = Math.sin(a) * (0.8 + rand() * 1.6) + 0.4;
        F.rot[j] = rand() * 6; F.rot[j + 1] = rand() * 6; F.rot[j + 2] = rand() * 6;
        F.spin[j] = (rand() - 0.5) * 8; F.spin[j + 1] = (rand() - 0.5) * 8; F.spin[j + 2] = (rand() - 0.5) * 8;
        F.phase[i] = rand() * 10;
      }
      crumb.visible = false;
      flash.position.copy(crumbWorld);
      flash.intensity = 6;
    }

    function update(dt) {
      time += dt;
      tin.rotation.y += spinSpeed * dt;
      crumbYaw.rotation.y = -tin.rotation.y;

      if (!burst) {
        // CRUMB floats up, turns to face us, shakes and cracks
        const rise = easeInOutSine((time - 0.35) / 1.2);
        crumb.position.y = 0.02 + rise * 1.2 + Math.sin(time * 2.2) * 0.02 * rise;
        crumb.rotation.x = 0.3 + rise * 0.75;
        const shake = smoothstep(1.3, BURST_AT, time);
        crumb.position.x = Math.sin(time * 61) * 0.012 * shake;
        crumb.rotation.z = Math.sin(time * 47) * 0.06 * shake;
        const c = crumb.userData.cracks;
        const crack = smoothstep(1.45, 2.0, time);
        c.visible = crack > 0;
        c.scale.set(Math.max(crack, 0.001), 1, Math.max(crack, 0.001));
        crumb.scale.setScalar(1 + rise * 0.35 + shake * 0.05 * Math.sin(time * 30));
        if (time >= BURST_AT) doBurst();
      } else {
        flash.intensity *= Math.exp(-dt * 5);
        const floorY = -6;
        let alive = 0;
        for (let i = 0; i < N; i++) {
          const j = i * 3;
          if (P.pos[j + 1] < floorY) continue;
          alive++;
          P.vel[j + 1] -= GRAVITY * dt;
          P.vel[j] *= Math.exp(-dt * 0.3);
          P.vel[j + 2] *= Math.exp(-dt * 0.3);
          P.pos[j] += P.vel[j] * dt;
          P.pos[j + 1] += P.vel[j + 1] * dt;
          P.pos[j + 2] += P.vel[j + 2] * dt;
          P.rot[j] += P.spin[j] * dt;
          P.rot[j + 1] += P.spin[j + 1] * dt;
          P.rot[j + 2] += P.spin[j + 2] * dt;
        }
        crumbsAlive = alive;
        if (alive) writeCrumbs();

        // foil flutters: heavy drag, low terminal speed, side-to-side sway
        let flakesAlive = 0;
        for (let i = 0; i < FLAKES; i++) {
          const j = i * 3;
          if (F.pos[j + 1] < floorY) continue;
          flakesAlive++;
          const drag = Math.exp(-dt * 2.2);
          F.vel[j] *= drag;
          F.vel[j + 2] *= drag;
          F.vel[j + 1] = Math.max(F.vel[j + 1] * drag - 2.4 * dt, -0.55);
          const sway = Math.sin(time * 3.2 + F.phase[i]);
          F.pos[j] += (F.vel[j] + sway * 0.35) * dt;
          F.pos[j + 1] += F.vel[j + 1] * dt;
          F.pos[j + 2] += F.vel[j + 2] * dt;
          F.rot[j] += F.spin[j] * dt;
          F.rot[j + 1] += F.spin[j + 1] * dt;
          F.rot[j + 2] += (F.spin[j + 2] + sway * 2) * dt;
        }
        if (flakesAlive) writeFlakes();
        // then the empty tin turns slowly, forever
        spinSpeed = lerp(spinSpeed, 0.22, 1 - Math.exp(-dt * 0.6));
      }
      return true;
    }
    stage.setUpdate(update);
    update(0);
    stage.invalidate();

    return { dispose() { try { stage.dispose(); } catch { /* ignore */ } } };
  } catch (err) {
    console.warn('[scene3d] win scene unavailable', err);
    try { stage?.dispose(); } catch { /* ignore */ }
    return noop();
  }
}
