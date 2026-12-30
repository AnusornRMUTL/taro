import * as THREE from 'three';

/**
 * Generates a high-resolution dark charcoal-velvet altar cloth texture
 * embroidered with antique-gold sacred geometry & celestial markings,
 * tuned for clear legibility under warm candlelight.
 */
export function createAltarClothTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Rich charcoal-slate velvet gradient (slightly lifted so details read crisply)
  const grad = ctx.createRadialGradient(size / 2, size / 2, 60, size / 2, size / 2, size * 0.7);
  grad.addColorStop(0, '#27272e');
  grad.addColorStop(0.55, '#1b1b21');
  grad.addColorStop(1, '#101014');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle woven velvet micro-grain
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},0.024)`;
    ctx.fillRect(x, y, 2, 1);

    const bv = 115 + Math.floor(Math.random() * 26);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  const drawSacredGeometry = (
    targetCtx: CanvasRenderingContext2D,
    strokeStyle: string,
    lineScale = 1
  ) => {
    const cx = size / 2;
    const cy = size / 2;
    targetCtx.save();
    targetCtx.strokeStyle = strokeStyle;
    targetCtx.fillStyle = strokeStyle;

    // Outer rectangular border
    targetCtx.lineWidth = 2 * lineScale;
    targetCtx.strokeRect(42, 42, size - 84, size - 84);
    targetCtx.lineWidth = 1 * lineScale;
    targetCtx.strokeRect(54, 54, size - 108, size - 108);

    // Corner filigree arcs
    const corners = [
      [54, 54, 0, Math.PI / 2],
      [size - 54, 54, Math.PI / 2, Math.PI],
      [size - 54, size - 54, Math.PI, Math.PI * 1.5],
      [54, size - 54, Math.PI * 1.5, Math.PI * 2],
    ];
    for (const [x, y, a1, a2] of corners) {
      targetCtx.beginPath();
      targetCtx.arc(x, y, 44, a1, a2);
      targetCtx.stroke();
      targetCtx.beginPath();
      targetCtx.arc(x, y, 58, a1, a2);
      targetCtx.stroke();
    }

    // Concentric ritual circles
    const radii = [385, 372, 318, 215, 118];
    radii.forEach((r, idx) => {
      targetCtx.lineWidth = (idx === 0 || idx === 2 ? 1.9 : 1.0) * lineScale;
      targetCtx.beginPath();
      targetCtx.arc(cx, cy, r, 0, Math.PI * 2);
      targetCtx.stroke();
    });

    // 12 Zodiac radial divisions
    targetCtx.lineWidth = 0.9 * lineScale;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      targetCtx.beginPath();
      targetCtx.moveTo(cx + Math.cos(a) * 318, cy + Math.sin(a) * 318);
      targetCtx.lineTo(cx + Math.cos(a) * 372, cy + Math.sin(a) * 372);
      targetCtx.stroke();
    }

    // 72 degree ticks
    for (let i = 0; i < 72; i++) {
      const a = (i * Math.PI * 2) / 72;
      const inner = i % 6 === 0 ? 372 : 378;
      targetCtx.beginPath();
      targetCtx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      targetCtx.lineTo(cx + Math.cos(a) * 385, cy + Math.sin(a) * 385);
      targetCtx.stroke();
    }

    // Inscribed 8-pointed alchemical star
    targetCtx.lineWidth = 1.1 * lineScale;
    for (let rot = 0; rot < 2; rot++) {
      targetCtx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const a = (i * Math.PI) / 2 + (rot * Math.PI) / 4;
        const x = cx + Math.cos(a) * 318;
        const y = cy + Math.sin(a) * 318;
        if (i === 0) targetCtx.moveTo(x, y);
        else targetCtx.lineTo(x, y);
      }
      targetCtx.stroke();
    }

    // Inner hexagram
    for (let rot = 0; rot < 2; rot++) {
      targetCtx.beginPath();
      for (let i = 0; i <= 3; i++) {
        const a = (i * Math.PI * 2) / 3 + rot * Math.PI - Math.PI / 2;
        const x = cx + Math.cos(a) * 215;
        const y = cy + Math.sin(a) * 215;
        if (i === 0) targetCtx.moveTo(x, y);
        else targetCtx.lineTo(x, y);
      }
      targetCtx.stroke();
    }

    // Lunar phases at the four cardinal points
    const cardinals = [
      [cx, cy - 345],
      [cx + 345, cy],
      [cx, cy + 345],
      [cx - 345, cy],
    ];
    for (const [mx, my] of cardinals) {
      targetCtx.beginPath();
      targetCtx.arc(mx, my, 12, 0, Math.PI * 2);
      targetCtx.stroke();
      targetCtx.beginPath();
      targetCtx.arc(mx, my, 4, 0, Math.PI * 2);
      targetCtx.fill();
    }

    // 12 zodiac glyphs in outer ring
    const glyphs = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
    targetCtx.font = '22px "Cinzel", serif';
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'middle';
    glyphs.forEach((g, i) => {
      const a = ((i + 0.5) * Math.PI * 2) / 12 - Math.PI / 2;
      const gx = cx + Math.cos(a) * 345;
      const gy = cy + Math.sin(a) * 345;
      targetCtx.save();
      targetCtx.translate(gx, gy);
      targetCtx.rotate(a + Math.PI / 2);
      targetCtx.fillText(g, 0, 0);
      targetCtx.restore();
    });

    targetCtx.restore();
  };

  drawSacredGeometry(ctx, 'rgba(178, 152, 102, 0.38)', 1);
  drawSacredGeometry(bCtx, 'rgba(220, 220, 220, 0.65)', 1.2);
  drawSacredGeometry(rCtx, 'rgba(85, 85, 85, 0.85)', 1.2);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;

  return { map, bumpMap, roughnessMap };
}

/**
 * Generates dark carved slate stone texture for altar plinth & surrounding temple walls.
 */
export function createSlateStoneTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#202026';
  ctx.fillRect(0, 0, size, size);

  // Subtle layered mineral streaks
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 18 + Math.random() * 80;
    const h = 1 + Math.random() * 4;
    const shade = 22 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgba(${shade},${shade},${shade + 5},0.24)`;
    ctx.fillRect(x, y, w, h);
  }

  // Fine stone grain
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.random() > 0.5 ? 210 : 8;
    ctx.fillStyle = `rgba(${v},${v},${v},0.038)`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates realistic natural beeswax diffuse, subsurface-scattering emissive,
 * and roughness maps for 3D LatheGeometry candles.
 * Note: UV.y = 0 is candle bottom, UV.y = 1 is the melted top crater near the flame.
 */
export function createCandleWaxTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 512;

  // 1. Aged ivory-parchment beeswax diffuse map (Canvas y=0 corresponds to UV.y=1 top!)
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dCtx = diffCanvas.getContext('2d')!;

  const diffGrad = dCtx.createLinearGradient(0, 0, 0, h);
  diffGrad.addColorStop(0.0, '#efe3cc'); // Warm translucent melted rim at top
  diffGrad.addColorStop(0.18, '#dfd0b4');
  diffGrad.addColorStop(0.55, '#bfb094');
  diffGrad.addColorStop(1.0, '#8d7f68'); // Slightly aged shadowed beeswax at base
  dCtx.fillStyle = diffGrad;
  dCtx.fillRect(0, 0, w, h);

  // Organic vertical wax flow streaks & subtle mottling
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const streakH = 18 + Math.random() * 110;
    const light = Math.random() > 0.45;
    dCtx.fillStyle = light ? 'rgba(255, 248, 232, 0.055)' : 'rgba(90, 72, 52, 0.05)';
    dCtx.fillRect(x, y, 1 + Math.random() * 3, streakH);
  }

  // 2. Subsurface-scattering (SSS) warm internal amber glow map near the top 38% of the candle
  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const eCtx = emCanvas.getContext('2d')!;

  const sssGrad = eCtx.createLinearGradient(0, 0, 0, h);
  sssGrad.addColorStop(0.0, '#ffb454'); // Hot translucent wax crater around wick
  sssGrad.addColorStop(0.07, '#ff7d26'); // Deep glowing amber just below rim
  sssGrad.addColorStop(0.19, '#b83e0b'); // Warm subsurface falloff through wax
  sssGrad.addColorStop(0.36, '#3b0e02');
  sssGrad.addColorStop(0.52, '#000000');
  sssGrad.addColorStop(1.0, '#000000');
  eCtx.fillStyle = sssGrad;
  eCtx.fillRect(0, 0, w, h);

  // 3. Subtle organic wax bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  for (let i = 0; i < 900; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const r = 2 + Math.random() * 9;
    const shade = 118 + Math.floor(Math.random() * 24);
    bCtx.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
    bCtx.beginPath();
    bCtx.ellipse(x, y, r * 0.6, r * 1.8, 0, 0, Math.PI * 2);
    bCtx.fill();
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;

  return { map, emissiveMap, bumpMap };
}

/**
 * Soft radial glow sprite for floating dust motes, candle halos, and incense wisps.
 */
export function createSoftParticleTexture(
  innerColor = 'rgba(255, 240, 210, 1)',
  midColor = 'rgba(185, 158, 108, 0.35)'
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.38, midColor);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
