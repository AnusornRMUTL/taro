import * as THREE from 'three';

const BACK_W = 768;
const BACK_H = 1320;
const FRONT_W = 1024;
const FRONT_H = 1764;
const CORNER_RATIO = 0.058 / 0.72; // Matches CARD_CORNER_RADIUS / CARD_WIDTH in CardDeck3D

const GOLD = '#b89f6d';
const GOLD_DIM = 'rgba(156, 132, 86, 0.38)';

const frontTextureCache = new Map<number, THREE.Texture>();
const frontLoadPromises = new Map<number, Promise<THREE.Texture>>();
let backTextureCache: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;
let frontRoughnessCache: THREE.CanvasTexture | null = null;

function padId(cardId: number): string {
  return String(cardId).padStart(2, '0');
}

/**
 * Public URL for the authentic 1909 Rider-Waite-Smith Full-HD archival scan.
 */
export function getCardImageUrl(cardId: number): string {
  return `/cards/${padId(cardId)}.jpg`;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  points: number,
  outerR: number,
  innerR: number
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Loads the Full-HD Rider-Waite-Smith scan and mounts it cleanly onto a
 * 1024×1764 HD CanvasTexture with micro-bleed crop (removing archival scan
 * edge borders), subtle chiaroscuro warmth for candlelit harmony, and a
 * delicate rounded antique-gold border frame.
 */
export function loadCardFrontTexture(cardId: number): Promise<THREE.Texture> {
  const cached = frontTextureCache.get(cardId);
  if (cached) return Promise.resolve(cached);

  const pending = frontLoadPromises.get(cardId);
  if (pending) return pending;

  const promise = loadHtmlImage(getCardImageUrl(cardId))
    .then((img) => {
      const canvas = document.createElement('canvas');
      canvas.width = FRONT_W;
      canvas.height = FRONT_H;
      const ctx = canvas.getContext('2d')!;

      // Base warm antique dark obsidian backing
      ctx.fillStyle = '#141316';
      ctx.fillRect(0, 0, FRONT_W, FRONT_H);

      // Draw Full-HD archival scan with slight 1.6% edge crop to eliminate raw scan corners
      const cropX = img.naturalWidth * 0.016;
      const cropY = img.naturalHeight * 0.014;
      const srcW = img.naturalWidth - cropX * 2;
      const srcH = img.naturalHeight - cropY * 2;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, cropX, cropY, srcW, srcH, 0, 0, FRONT_W, FRONT_H);

      // Subtle atmospheric patina & edge vignette so the HD card sits naturally
      // in a candlelit grey-black ritual chamber without washing out original details
      const vig = ctx.createRadialGradient(
        FRONT_W / 2,
        FRONT_H / 2,
        FRONT_W * 0.34,
        FRONT_W / 2,
        FRONT_H / 2,
        FRONT_H * 0.62
      );
      vig.addColorStop(0, 'rgba(18, 16, 14, 0)');
      vig.addColorStop(0.78, 'rgba(14, 13, 12, 0.14)');
      vig.addColorStop(1, 'rgba(10, 10, 12, 0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, FRONT_W, FRONT_H);

      // Slight cool-smoky desaturation veil (very subtle, keeps HD artwork rich & authentic)
      ctx.fillStyle = 'rgba(14, 14, 18, 0.08)';
      ctx.fillRect(0, 0, FRONT_W, FRONT_H);

      // Rounded antique-gold outer trim matching the 3D beveled rounded corners
      const rOuter = FRONT_W * CORNER_RATIO;
      ctx.strokeStyle = 'rgba(156, 132, 86, 0.72)';
      ctx.lineWidth = 8;
      traceRoundedRect(ctx, 10, 10, FRONT_W - 20, FRONT_H - 20, Math.max(12, rOuter - 8));
      ctx.stroke();

      ctx.strokeStyle = 'rgba(20, 19, 22, 0.65)';
      ctx.lineWidth = 3;
      traceRoundedRect(ctx, 18, 18, FRONT_W - 36, FRONT_H - 36, Math.max(10, rOuter - 16));
      ctx.stroke();

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;

      frontTextureCache.set(cardId, tex);
      frontLoadPromises.delete(cardId);
      return tex;
    })
    .catch((err) => {
      frontLoadPromises.delete(cardId);
      throw err;
    });

  frontLoadPromises.set(cardId, promise);
  return promise;
}

/**
 * Shared roughness map for card fronts: matte antique cardstock with
 * slightly smoother metallic-gold rounded border catching candlelight.
 */
export function getCardFrontRoughnessMap(): THREE.CanvasTexture {
  if (frontRoughnessCache) return frontRoughnessCache;
  const w = 256;
  const h = 440;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(0, 0, w, h);

  // Subtle paper tooth
  for (let i = 0; i < 3200; i++) {
    const x = (i * 97) % w;
    const y = (i * 173 + Math.floor(i / 5)) % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Glossy gilded rounded perimeter
  const r = w * CORNER_RATIO;
  ctx.strokeStyle = '#383838';
  ctx.lineWidth = 8;
  traceRoundedRect(ctx, 5, 5, w - 10, h - 10, Math.max(8, r - 4));
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  frontRoughnessCache = tex;
  return tex;
}

/**
 * Completely 180-degree rotationally symmetrical antique-gold engraved card back
 * with rounded borders conforming cleanly to the rounded 3D card silhouette.
 */
export function getCardBackTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (backTextureCache) return backTextureCache;

  const canvas = document.createElement('canvas');
  canvas.width = BACK_W;
  canvas.height = BACK_H;
  const ctx = canvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = BACK_W;
  roughCanvas.height = BACK_H;
  const rCtx = roughCanvas.getContext('2d')!;

  // Matte charcoal-obsidian base
  const grad = ctx.createRadialGradient(BACK_W / 2, BACK_H / 2, 40, BACK_W / 2, BACK_H / 2, 740);
  grad.addColorStop(0, '#1c1c22');
  grad.addColorStop(0.65, '#111116');
  grad.addColorStop(1, '#09090c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, BACK_W, BACK_H);

  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, BACK_W, BACK_H);

  const cornerR = BACK_W * CORNER_RATIO;

  const drawOrnatePattern = (tCtx: CanvasRenderingContext2D, stroke: string, strokeSub: string) => {
    const cx = BACK_W / 2;
    const cy = BACK_H / 2;

    // Triple rounded antique-gold borders following the curved corners
    tCtx.strokeStyle = stroke;
    tCtx.lineWidth = 6;
    traceRoundedRect(tCtx, 22, 22, BACK_W - 44, BACK_H - 44, Math.max(14, cornerR - 14));
    tCtx.stroke();

    tCtx.strokeStyle = strokeSub;
    tCtx.lineWidth = 2.2;
    traceRoundedRect(tCtx, 42, 42, BACK_W - 84, BACK_H - 84, Math.max(12, cornerR - 24));
    tCtx.stroke();

    traceRoundedRect(tCtx, 62, 62, BACK_W - 124, BACK_H - 124, Math.max(10, cornerR - 32));
    tCtx.stroke();

    // Symmetrical fine diamond lattice clipped inside inner rounded frame
    tCtx.save();
    traceRoundedRect(tCtx, 64, 64, BACK_W - 128, BACK_H - 128, Math.max(10, cornerR - 32));
    tCtx.clip();
    tCtx.strokeStyle = strokeSub;
    tCtx.lineWidth = 1;
    for (let i = -BACK_H; i < BACK_W + BACK_H; i += 52) {
      tCtx.beginPath();
      tCtx.moveTo(i, 0);
      tCtx.lineTo(i + BACK_H, BACK_H);
      tCtx.moveTo(i, BACK_H);
      tCtx.lineTo(i + BACK_H, 0);
      tCtx.stroke();
    }
    tCtx.restore();

    // Central dark medallion mask so mandala reads crisply
    if (tCtx === ctx) {
      tCtx.fillStyle = '#111116';
      tCtx.beginPath();
      tCtx.ellipse(cx, cy, 244, 348, 0, 0, Math.PI * 2);
      tCtx.fill();
    }

    // Symmetrical celestial mandala
    tCtx.strokeStyle = stroke;
    tCtx.lineWidth = 3.5;
    tCtx.beginPath();
    tCtx.ellipse(cx, cy, 244, 348, 0, 0, Math.PI * 2);
    tCtx.stroke();

    tCtx.strokeStyle = strokeSub;
    tCtx.lineWidth = 2;
    tCtx.beginPath();
    tCtx.ellipse(cx, cy, 222, 326, 0, 0, Math.PI * 2);
    tCtx.stroke();

    // Central astrolabe rings
    tCtx.strokeStyle = stroke;
    tCtx.lineWidth = 3.2;
    tCtx.beginPath();
    tCtx.arc(cx, cy, 170, 0, Math.PI * 2);
    tCtx.stroke();
    tCtx.beginPath();
    tCtx.arc(cx, cy, 122, 0, Math.PI * 2);
    tCtx.stroke();

    // 8-pointed celestial compass star (exact 180° symmetry)
    tCtx.lineWidth = 2.8;
    drawStar(tCtx, cx, cy, 8, 168, 50);
    tCtx.stroke();
    drawStar(tCtx, cx, cy, 8, 78, 26);
    tCtx.stroke();

    // Top and bottom mirrored lunar crescents & stars
    for (const dir of [-1, 1]) {
      const py = cy + dir * 438;
      tCtx.strokeStyle = stroke;
      tCtx.lineWidth = 3;
      tCtx.beginPath();
      tCtx.arc(cx, py, 54, 0, Math.PI * 2);
      tCtx.stroke();
      drawStar(tCtx, cx, py, 6, 33, 12);
      tCtx.stroke();

      const my = cy + dir * 252;
      tCtx.beginPath();
      tCtx.arc(
        cx,
        my,
        36,
        dir === -1 ? 0.1 * Math.PI : 1.1 * Math.PI,
        dir === -1 ? 0.9 * Math.PI : 1.9 * Math.PI
      );
      tCtx.stroke();
    }

    // Four symmetric corner filigree rosettes
    const corners = [
      [112, 112],
      [BACK_W - 112, 112],
      [112, BACK_H - 112],
      [BACK_W - 112, BACK_H - 112],
    ];
    for (const [x, y] of corners) {
      tCtx.strokeStyle = stroke;
      tCtx.lineWidth = 2.4;
      drawStar(tCtx, x, y, 4, 32, 10);
      tCtx.stroke();
    }
  };

  drawOrnatePattern(ctx, GOLD, GOLD_DIM);
  drawOrnatePattern(rCtx, '#383838', '#686868');

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;

  backTextureCache = { map, roughnessMap };
  return backTextureCache;
}
