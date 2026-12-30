import gsap from 'gsap';
import * as THREE from 'three';
import { ReadingState } from '../core/types';
import {
  createAltarClothTextures,
  createCandleWaxTextures,
  createSlateStoneTexture,
  createSoftParticleTexture,
} from '../textures/environmentTextures';

interface CandleUnit {
  light: THREE.PointLight;
  baseIntensity: number;
  flameMat: THREE.ShaderMaterial;
  waxMat: THREE.MeshStandardMaterial;
  poolMat: THREE.MeshStandardMaterial;
  innerHalo: THREE.Sprite;
  outerHalo: THREE.Sprite;
  phase: number;
  basePos: THREE.Vector3;
}

interface CameraPreset {
  pos: [number, number, number];
  lookAt: [number, number, number];
}

const CAMERA_PRESETS: Record<ReadingState, CameraPreset> = {
  INTRO: { pos: [0, 3.55, 5.05], lookAt: [0, 0.22, -0.5] },
  SELECT_SPREAD: { pos: [0, 3.4, 4.4], lookAt: [0, 0.1, -0.35] },
  INTENTION: { pos: [0, 2.25, 2.95], lookAt: [0, 0.3, -1.25] },
  SHUFFLING: { pos: [0, 3.15, 3.15], lookAt: [0, 0.08, 0.05] },
  CUTTING: { pos: [0, 3.35, 3.05], lookAt: [0, 0.05, 0.05] },
  SPREADING: { pos: [0, 4.1, 2.85], lookAt: [0, 0.0, 0.18] },
  PICKING: { pos: [0, 4.25, 2.75], lookAt: [0, 0.0, 0.15] },
  REVEALING: { pos: [0, 3.0, 2.45], lookAt: [0, 0.08, -0.22] },
  INTERPRETATION: { pos: [0, 3.65, 3.3], lookAt: [0, -0.35, -0.15] },
};

const FLAME_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uFlicker;

  varying float vHeight;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vHeight = uv.y;
    vec3 pos = position;

    // Anchor base at wick (h = 0), sway & breathe smoothly toward tip (h = 1)
    float h = clamp(vHeight, 0.0, 1.0);
    float swayWeight = pow(h, 1.65);
    float t = uTime + uPhase;

    float swayX = (sin(t * 5.2) * 0.009 + sin(t * 11.4 + h * 3.0) * 0.0045) * swayWeight;
    float swayZ = (cos(t * 4.6) * 0.008 + cos(t * 9.8 + h * 2.5) * 0.004) * swayWeight;

    pos.x += swayX;
    pos.z += swayZ;
    pos.y *= (0.94 + uFlicker * 0.11);

    // Slight pinch breathing along height
    float widthPulse = 1.0 + sin(t * 8.5 - h * 4.0) * 0.045 * h;
    pos.x *= widthPulse;
    pos.z *= widthPulse;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FLAME_FRAGMENT_SHADER = /* glsl */ `
  varying float vHeight;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float h = clamp(vHeight, 0.0, 1.0);
    // 1.0 at center facing camera, 0.0 at grazing silhouette edge
    float facing = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);

    // Physical candle flame color zones:
    // 1) Cobalt-blue oxygen rich base around wick
    vec3 blueBase = vec3(0.18, 0.44, 1.0);
    // 2) Warm dark hollow core just above wick
    vec3 darkHollow = vec3(0.42, 0.18, 0.05);
    // 3) Brilliant incandescent white-cream center
    vec3 brightHeart = vec3(1.0, 0.98, 0.86);
    // 4) Golden yellow-amber body
    vec3 goldBody = vec3(1.0, 0.76, 0.24);
    // 5) Deep warm orange tip
    vec3 orangeTip = vec3(0.98, 0.40, 0.07);

    vec3 col = mix(blueBase, goldBody, smoothstep(0.04, 0.30, h));
    col = mix(col, brightHeart, smoothstep(0.18, 0.46, h) * (1.0 - smoothstep(0.62, 0.90, h)));
    col = mix(col, orangeTip, smoothstep(0.68, 0.98, h));

    // Subtle dark pyrolysis inner pocket near lower-center right above wick
    float hollowMask = smoothstep(0.06, 0.18, h) * (1.0 - smoothstep(0.22, 0.38, h)) * pow(facing, 1.8);
    col = mix(col, darkHollow, hollowMask * 0.55);

    // Blue rim accent near lower outer edge
    float blueRim = (1.0 - smoothstep(0.0, 0.32, h)) * (1.0 - pow(facing, 0.9));
    col = mix(col, blueBase, blueRim * 0.65);

    // Soft edge & tip alpha so there are zero hard polygon edges
    float edgeAlpha = smoothstep(0.04, 0.52, facing);
    float baseAlpha = smoothstep(0.0, 0.07, h);
    float tipAlpha = 1.0 - smoothstep(0.86, 1.0, h);
    float alpha = edgeAlpha * baseAlpha * tipAlpha * 0.96;

    gl_FragColor = vec4(col * 1.22, alpha);
  }
`;

/**
 * Builds a sculpted teardrop flame geometry whose Y runs [0 .. flameHeight]
 * and UV.y runs [0 .. 1] from wick base to pointed tip.
 */
function createTeardropFlameGeometry(flameHeight = 0.185, maxRadius = 0.036): THREE.BufferGeometry {
  const segU = 24;
  const segV = 28;
  const geo = new THREE.SphereGeometry(1, segU, segV);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    // Sphere y is [-1 .. +1]; remap to h in [0 .. 1]
    const rawY = pos.getY(i);
    const h = THREE.MathUtils.clamp((rawY + 1) * 0.5, 0, 1);

    // Teardrop radius envelope: plump lower belly at h ≈ 0.25, tapering smoothly to sharp tip at h = 1
    const belly = Math.pow(Math.sin(Math.pow(h, 0.68) * Math.PI), 0.85);
    const taper = 1.0 - 0.38 * h;
    const r = maxRadius * belly * taper;

    // Direction in XZ
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const lenXZ = Math.hypot(vx, vz) || 1;
    const nx = lenXZ > 1e-5 ? vx / lenXZ : 0;
    const nz = lenXZ > 1e-5 ? vz / lenXZ : 0;

    pos.setXYZ(i, nx * r, h * flameHeight, nz * r);
    uv.setY(i, h);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a turned antique brass candlestick holder with molded base, knop, and wide drip saucer.
 */
function createTurnedBrassHolderGeometry(radius: number, pedestalHeight: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(radius * 1.95, 0),
    new THREE.Vector2(radius * 1.92, pedestalHeight * 0.14),
    new THREE.Vector2(radius * 1.55, pedestalHeight * 0.24),
    new THREE.Vector2(radius * 0.68, pedestalHeight * 0.42),
    new THREE.Vector2(radius * 0.96, pedestalHeight * 0.58), // Decorative central knop
    new THREE.Vector2(radius * 0.62, pedestalHeight * 0.74),
    new THREE.Vector2(radius * 1.78, pedestalHeight * 0.9),  // Wide wax drip pan
    new THREE.Vector2(radius * 1.9, pedestalHeight * 1.02),  // Rolled saucer lip
    new THREE.Vector2(radius * 1.72, pedestalHeight * 1.02),
    new THREE.Vector2(radius * 1.48, pedestalHeight * 0.92), // Saucer basin floor
    new THREE.Vector2(radius * 0.95, pedestalHeight * 0.92),
    new THREE.Vector2(0.001, pedestalHeight * 0.92),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an organic beeswax pillar with tapered walls, an uneven melted top lip,
 * a concave wax crater around the wick, and exact height-mapped UVs for SSS glow.
 */
function createMeltedWaxPillarGeometry(
  radius: number,
  height: number,
  seed: number
): { geometry: THREE.LatheGeometry; rimHeightAtAngle: (theta: number) => number } {
  const rimWave = (theta: number) =>
    Math.sin(theta * 2 + seed) * 0.018 +
    Math.cos(theta * 3 - seed * 1.4) * 0.011 +
    Math.sin(theta * 5 + seed * 0.7) * 0.005;

  const craterDepth = radius * 0.34;
  const pts: THREE.Vector2[] = [];
  const wallSteps = 22;

  // Bottom center to outer base
  pts.push(new THREE.Vector2(0.001, 0));
  pts.push(new THREE.Vector2(radius * 1.03, 0));

  // Slightly organic vertical wall up to outer rim
  for (let i = 1; i <= wallSteps; i++) {
    const t = i / wallSteps;
    const bulge = Math.sin(t * Math.PI * 3 + seed) * 0.0035;
    const r = radius * (1.03 - t * 0.06) + bulge;
    pts.push(new THREE.Vector2(r, t * height));
  }

  // Rounded melted lip rolling inward into concave liquid-wax crater
  pts.push(new THREE.Vector2(radius * 0.91, height + 0.008));
  pts.push(new THREE.Vector2(radius * 0.78, height - craterDepth * 0.35));
  pts.push(new THREE.Vector2(radius * 0.52, height - craterDepth * 0.82));
  pts.push(new THREE.Vector2(radius * 0.22, height - craterDepth * 0.98));
  pts.push(new THREE.Vector2(0.001, height - craterDepth));

  const geo = new THREE.LatheGeometry(pts, 40);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const theta = Math.atan2(z, x);

    // Smoothly apply uneven melted lip height near upper 35% of outer wall & lip
    const heightRatio = THREE.MathUtils.clamp(y / height, 0, 1.1);
    const rimInfluence = THREE.MathUtils.smoothstep(heightRatio, 0.62, 1.0) * THREE.MathUtils.smoothstep(r, radius * 0.35, radius * 0.92);
    const newY = y + rimWave(theta) * rimInfluence;
    pos.setY(i, newY);

    // Map UV.y strictly to vertical height so SSS emissive glow hugs the top rim & crater
    uv.setY(i, THREE.MathUtils.clamp(newY / (height + 0.02), 0, 1));
  }

  geo.computeVertexNormals();
  return {
    geometry: geo,
    rimHeightAtAngle: (theta: number) => height + rimWave(theta),
  };
}

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly orbMesh: THREE.Mesh;

  private container: HTMLElement;
  private candles: CandleUnit[] = [];
  private altarKeyLight!: THREE.SpotLight;
  private dustPoints: THREE.Points;
  private dustBaseY: Float32Array;
  private smokeSprites: Array<{ sprite: THREE.Sprite; seed: number; baseX: number; baseZ: number }> = [];
  private focusSpot: THREE.SpotLight;
  private focusTarget: THREE.Object3D;
  private orbGlowMat: THREE.MeshStandardMaterial;
  private orbRing: THREE.Mesh;
  private burstParticles: Array<{
    points: THREE.Points;
    velocities: Float32Array;
    age: number;
    maxAge: number;
  }> = [];

  private baseCamPos = new THREE.Vector3(...CAMERA_PRESETS.INTRO.pos);
  private baseLookAt = new THREE.Vector3(...CAMERA_PRESETS.INTRO.lookAt);
  private pointerNorm = { x: 0, y: 0 };
  private smoothedPointer = { x: 0, y: 0 };
  private intentionEnergy = 0;
  // Brighter initial Intro illumination (0.65 -> 1.0 upon entering)
  private chamberIllumination = 0.65;

  private clock = new THREE.Clock();
  private frameId = 0;
  private tickCallbacks: Array<(dt: number, elapsed: number) => void> = [];

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0d0d11');
    // Cleaner, less oppressive fog so back candles & stone chamber details stay legible
    this.scene.fog = new THREE.FogExp2('#0d0d11', 0.055);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 45);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseLookAt);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.32;
    container.appendChild(this.renderer.domElement);

    // Reveal spotlight
    this.focusTarget = new THREE.Object3D();
    this.focusTarget.position.set(0, 0, -0.2);
    this.scene.add(this.focusTarget);

    this.focusSpot = new THREE.SpotLight('#f6e7cb', 0, 14, Math.PI / 5.2, 0.68, 1.25);
    this.focusSpot.position.set(0, 4.8, 0.8);
    this.focusSpot.target = this.focusTarget;
    this.focusSpot.castShadow = true;
    this.focusSpot.shadow.mapSize.set(1024, 1024);
    this.focusSpot.shadow.bias = -0.0005;
    this.scene.add(this.focusSpot);

    this.setupLighting();
    this.buildChamberAndAltar();
    this.buildCandles();

    const orbSetup = this.buildObsidianOrb();
    this.orbMesh = orbSetup.orb;
    this.orbGlowMat = orbSetup.mat;
    this.orbRing = orbSetup.ring;

    const dust = this.buildDustMotes();
    this.dustPoints = dust.points;
    this.dustBaseY = dust.baseY;

    this.buildIncenseHolder();

    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointermove', this.onPointerMove);

    this.animate();
  }

  private setupLighting(): void {
    // Lifted ambient hemisphere fill so dark slate & shadows have rich visible detail
    const hemi = new THREE.HemisphereLight('#9aaac6', '#2c2319', 0.6);
    this.scene.add(hemi);

    // Cool silver-blue moonlight streaming from high arched stone window behind-left
    const moon = new THREE.DirectionalLight('#b8c8df', 1.38);
    moon.position.set(-4.2, 6.4, -4.6);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.near = 1;
    moon.shadow.camera.far = 18;
    moon.shadow.camera.left = -4.4;
    moon.shadow.camera.right = 4.4;
    moon.shadow.camera.top = 4.4;
    moon.shadow.camera.bottom = -4.4;
    moon.shadow.bias = -0.0006;
    this.scene.add(moon);

    // Warm soft overhead sanctuary key light illuminating the altar cloth & tarot cards clearly
    const keyTarget = new THREE.Object3D();
    keyTarget.position.set(0, 0, 0.1);
    this.scene.add(keyTarget);

    this.altarKeyLight = new THREE.SpotLight('#ffead0', 2.8 * this.chamberIllumination, 14, Math.PI / 2.8, 0.88, 1.35);
    this.altarKeyLight.position.set(0, 5.2, 1.6);
    this.altarKeyLight.target = keyTarget;
    this.scene.add(this.altarKeyLight);

    // Soft frontal golden-silver fill so tilted cards never look dim
    const frontRim = new THREE.DirectionalLight('#d8c8ab', 0.56);
    frontRim.position.set(1.4, 4.2, 4.8);
    this.scene.add(frontRim);
  }

  private buildChamberAndAltar(): void {
    const slateTex = createSlateStoneTexture();
    const cloth = createAltarClothTextures();

    // Stone altar slab
    const tableGeo = new THREE.BoxGeometry(7.8, 0.32, 5.2);
    const tableMat = new THREE.MeshStandardMaterial({
      map: slateTex,
      color: '#2e2e36',
      roughness: 0.82,
      metalness: 0.09,
    });
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.position.set(0, -0.16, -0.15);
    table.receiveShadow = true;
    this.scene.add(table);

    // Tarnished bronze inlay trim around altar edge
    const trimGeo = new THREE.BoxGeometry(7.86, 0.028, 5.26);
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#7d6946',
      roughness: 0.4,
      metalness: 0.75,
    });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.set(0, -0.025, -0.15);
    this.scene.add(trim);

    // Embroidered dark velvet ritual cloth
    const clothGeo = new THREE.BoxGeometry(5.85, 0.014, 3.95);
    const clothMat = new THREE.MeshStandardMaterial({
      map: cloth.map,
      bumpMap: cloth.bumpMap,
      bumpScale: 0.008,
      roughnessMap: cloth.roughnessMap,
      roughness: 0.88,
      metalness: 0.16,
    });
    const clothMesh = new THREE.Mesh(clothGeo, clothMat);
    clothMesh.position.set(0, 0.002, -0.05);
    clothMesh.receiveShadow = true;
    this.scene.add(clothMesh);

    // Distant dark arched stone chamber backdrop
    const wallGeo = new THREE.CylinderGeometry(11.5, 11.5, 10, 32, 1, true, Math.PI * 0.65, Math.PI * 0.7);
    const wallMat = new THREE.MeshStandardMaterial({
      map: slateTex,
      color: '#1d1d24',
      roughness: 0.92,
      side: THREE.BackSide,
    });
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.set(0, 3.0, -1.0);
    this.scene.add(wall);
  }

  private buildCandles(): void {
    const configs = [
      {
        pos: new THREE.Vector3(-2.38, 0, -1.36),
        pedestalH: 0.16,
        waxH: 0.84,
        radius: 0.135,
        intensity: 4.3,
        phase: 0.0,
        seed: 1.2,
      },
      {
        pos: new THREE.Vector3(-1.92, 0, -1.62),
        pedestalH: 0.09,
        waxH: 0.5,
        radius: 0.115,
        intensity: 3.2,
        phase: 2.1,
        seed: 3.7,
      },
      {
        pos: new THREE.Vector3(2.36, 0, -1.38),
        pedestalH: 0.15,
        waxH: 0.76,
        radius: 0.13,
        intensity: 4.1,
        phase: 4.3,
        seed: 5.4,
      },
      {
        pos: new THREE.Vector3(1.92, 0, -1.66),
        pedestalH: 0.08,
        waxH: 0.44,
        radius: 0.11,
        intensity: 2.9,
        phase: 5.9,
        seed: 8.1,
      },
    ];

    const brassMat = new THREE.MeshStandardMaterial({
      color: '#806a43',
      roughness: 0.34,
      metalness: 0.84,
    });

    const waxTex = createCandleWaxTextures();
    const flameGeo = createTeardropFlameGeometry(0.195, 0.038);

    const innerHaloTex = createSoftParticleTexture(
      'rgba(255, 236, 185, 0.95)',
      'rgba(255, 160, 62, 0.36)'
    );
    const outerHaloTex = createSoftParticleTexture(
      'rgba(255, 175, 82, 0.42)',
      'rgba(195, 95, 24, 0.12)'
    );

    const dripBeadGeo = new THREE.SphereGeometry(1, 10, 10);

    for (const cfg of configs) {
      const group = new THREE.Group();
      group.position.copy(cfg.pos);

      // 1. Turned antique brass candlestick pedestal + wide drip saucer
      const holderGeo = createTurnedBrassHolderGeometry(cfg.radius, cfg.pedestalH);
      const holder = new THREE.Mesh(holderGeo, brassMat);
      holder.castShadow = true;
      holder.receiveShadow = true;
      group.add(holder);

      const waxBaseY = cfg.pedestalH * 0.92;

      // 2. Subsurface-scattered beeswax pillar with uneven melted lip & concave crater
      const waxMat = new THREE.MeshStandardMaterial({
        map: waxTex.map,
        emissive: new THREE.Color('#ff8c34'),
        emissiveMap: waxTex.emissiveMap,
        emissiveIntensity: 0.95,
        bumpMap: waxTex.bumpMap,
        bumpScale: 0.003,
        roughness: 0.48,
        metalness: 0.02,
      });

      const { geometry: waxGeo, rimHeightAtAngle } = createMeltedWaxPillarGeometry(
        cfg.radius,
        cfg.waxH,
        cfg.seed
      );
      const waxMesh = new THREE.Mesh(waxGeo, waxMat);
      waxMesh.position.y = waxBaseY;
      waxMesh.castShadow = true;
      waxMesh.receiveShadow = true;
      group.add(waxMesh);

      // 3. Glossy wet melted-wax pool inside the concave crater
      const craterDepth = cfg.radius * 0.34;
      const poolY = waxBaseY + cfg.waxH - craterDepth * 0.72;
      const poolMat = new THREE.MeshStandardMaterial({
        color: '#f5dfb8',
        emissive: new THREE.Color('#ff8e2e'),
        emissiveIntensity: 0.78,
        roughness: 0.08,
        metalness: 0.04,
      });
      const poolMesh = new THREE.Mesh(new THREE.CircleGeometry(cfg.radius * 0.72, 24), poolMat);
      poolMesh.rotation.x = -Math.PI / 2;
      poolMesh.position.y = poolY;
      group.add(poolMesh);

      // 4. Hardened 3D wax drips cascading down the sides + pooled drops in saucer
      const dripCount = 7;
      for (let d = 0; d < dripCount; d++) {
        // Pseudo-random deterministic angle & drip length
        const angle = (d / dripCount) * Math.PI * 2 + ((cfg.seed * (d + 1) * 1.37) % 0.7);
        const frac = 0.18 + (((d * 7 + Math.floor(cfg.seed * 10)) % 11) / 11) * 0.62;
        const dripLen = cfg.waxH * frac;
        const topRimY = waxBaseY + rimHeightAtAngle(angle) - 0.006;
        const dripThickness = 0.0075 + (d % 3) * 0.0024;

        // Tapered rivulet stream clinging to outer wax surface
        const streamGeo = new THREE.CylinderGeometry(
          dripThickness * 0.72,
          dripThickness * 1.05,
          dripLen,
          8
        );
        // Material slightly brighter/warmer for shorter upper drips near flame
        const dripMat =
          frac < 0.38
            ? new THREE.MeshStandardMaterial({
                color: '#eadbc0',
                emissive: new THREE.Color('#e86c1c'),
                emissiveIntensity: 0.42,
                roughness: 0.34,
              })
            : new THREE.MeshStandardMaterial({
                color: '#d4c4a8',
                emissive: new THREE.Color('#5c2206'),
                emissiveIntensity: 0.16,
                roughness: 0.42,
              });

        const radialDist = cfg.radius * 0.975;
        const dx = Math.cos(angle) * radialDist;
        const dz = Math.sin(angle) * radialDist;

        const stream = new THREE.Mesh(streamGeo, dripMat);
        stream.position.set(dx, topRimY - dripLen / 2, dz);
        group.add(stream);

        // Frozen teardrop bead at bottom of rivulet
        const bead = new THREE.Mesh(dripBeadGeo, dripMat);
        bead.scale.set(dripThickness * 1.32, dripThickness * 1.75, dripThickness * 1.32);
        bead.position.set(dx * 1.01, topRimY - dripLen, dz * 1.01);
        group.add(bead);
      }

      // A couple of frozen wax droplets resting inside the brass saucer dish
      for (let p = 0; p < 3; p++) {
        const pAngle = cfg.seed + p * 2.15;
        const pDist = cfg.radius * (1.16 + (p % 2) * 0.2);
        const drop = new THREE.Mesh(
          dripBeadGeo,
          new THREE.MeshStandardMaterial({ color: '#c4b498', roughness: 0.45 })
        );
        drop.scale.set(0.016, 0.008, 0.014);
        drop.position.set(Math.cos(pAngle) * pDist, waxBaseY + 0.004, Math.sin(pAngle) * pDist);
        group.add(drop);
      }

      // 5. Curved braided charred wick + glowing red-orange ember tip
      const wickStart = new THREE.Vector3(0, poolY - 0.01, 0);
      const wickMid = new THREE.Vector3(0.002, poolY + 0.032, 0.001);
      const wickTip = new THREE.Vector3(0.008, poolY + 0.058, 0.004);
      const wickCurve = new THREE.QuadraticBezierCurve3(wickStart, wickMid, wickTip);
      const wickGeo = new THREE.TubeGeometry(wickCurve, 10, 0.0052, 8, false);
      const wickMat = new THREE.MeshStandardMaterial({
        color: '#191614',
        roughness: 0.95,
      });
      const wickMesh = new THREE.Mesh(wickGeo, wickMat);
      group.add(wickMesh);

      // Glowing ember speck at the tip of the wick
      const emberTip = new THREE.Mesh(
        new THREE.SphereGeometry(0.0068, 8, 8),
        new THREE.MeshBasicMaterial({ color: '#ff6418' })
      );
      emberTip.position.copy(wickTip);
      group.add(emberTip);

      // 6. Multi-zone GLSL Shader Teardrop Flame anchored right around the wick tip
      const flameMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: cfg.phase },
          uFlicker: { value: 1.0 },
        },
        vertexShader: FLAME_VERTEX_SHADER,
        fragmentShader: FLAME_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const flameBaseY = poolY + 0.036;
      const flameMesh = new THREE.Mesh(flameGeo, flameMat);
      flameMesh.position.set(0.005, flameBaseY, 0.002);
      group.add(flameMesh);

      // 7. Dual-stage soft additive flame corona & outer atmospheric bloom
      const innerHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: innerHaloTex,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: 0.78,
        })
      );
      innerHalo.position.set(0.005, flameBaseY + 0.085, 0.002);
      innerHalo.scale.set(0.42, 0.52, 1);
      group.add(innerHalo);

      const outerHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: outerHaloTex,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: 0.52,
        })
      );
      outerHalo.position.set(0.005, flameBaseY + 0.1, 0.002);
      outerHalo.scale.set(1.05, 1.05, 1);
      group.add(outerHalo);

      // 8. Real warm flickering PointLight with wider throw across the altar
      const light = new THREE.PointLight(
        '#ffb469',
        cfg.intensity * this.chamberIllumination,
        12.5,
        1.55
      );
      light.position.set(cfg.pos.x, flameBaseY + 0.15, cfg.pos.z);
      this.scene.add(light);

      this.scene.add(group);
      this.candles.push({
        light,
        baseIntensity: cfg.intensity,
        flameMat,
        waxMat,
        poolMat,
        innerHalo,
        outerHalo,
        phase: cfg.phase,
        basePos: light.position.clone(),
      });
    }
  }

  private buildObsidianOrb(): {
    orb: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    ring: THREE.Mesh;
  } {
    const orbGroup = new THREE.Group();
    orbGroup.position.set(0, 0.02, -1.52);

    // Carved dark bronze ring pedestal
    const stand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.12, 24),
      new THREE.MeshStandardMaterial({
        color: '#4f422d',
        roughness: 0.4,
        metalness: 0.78,
      })
    );
    stand.position.y = 0.06;
    stand.castShadow = true;
    orbGroup.add(stand);

    // Obsidian scrying sphere
    const mat = new THREE.MeshStandardMaterial({
      color: '#14161e',
      emissive: '#9c8456',
      emissiveIntensity: 0.06,
      roughness: 0.08,
      metalness: 0.45,
    });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 32, 32), mat);
    orb.position.y = 0.31;
    orb.castShadow = true;
    orbGroup.add(orb);

    // Subtle astrolabe golden ring encircling the orb
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.008, 12, 64),
      new THREE.MeshStandardMaterial({
        color: '#b29764',
        emissive: '#9c8456',
        emissiveIntensity: 0.2,
        roughness: 0.32,
        metalness: 0.85,
      })
    );
    ring.position.y = 0.31;
    ring.rotation.x = Math.PI * 0.42;
    orbGroup.add(ring);

    this.scene.add(orbGroup);
    return { orb, mat, ring };
  }

  private buildIncenseHolder(): void {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.11, 0.045, 16),
      new THREE.MeshStandardMaterial({ color: '#433e36', roughness: 0.5, metalness: 0.68 })
    );
    base.position.set(1.88, 0.024, -1.08);
    this.scene.add(base);

    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.32, 6),
      new THREE.MeshStandardMaterial({ color: '#4a3f37', roughness: 0.9 })
    );
    stick.position.set(1.88, 0.15, -1.08);
    stick.rotation.z = -0.35;
    this.scene.add(stick);

    const ember = new THREE.Mesh(
      new THREE.SphereGeometry(0.012, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ff642e' })
    );
    ember.position.set(1.93, 0.295, -1.08);
    this.scene.add(ember);

    const smokeTex = createSoftParticleTexture('rgba(205, 210, 220, 0.25)', 'rgba(140, 146, 158, 0.08)');
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.24,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(1.93, 0.34 + i * 0.22, -1.08);
      sprite.scale.set(0.28, 0.28, 1);
      this.scene.add(sprite);
      this.smokeSprites.push({
        sprite,
        seed: i * 0.77,
        baseX: 1.93,
        baseZ: -1.08,
      });
    }
  }

  private buildDustMotes(): { points: THREE.Points; baseY: Float32Array } {
    const count = 140;
    const positions = new Float32Array(count * 3);
    const baseY = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 7.2;
      const y = 0.25 + Math.random() * 3.4;
      positions[i * 3 + 1] = y;
      baseY[i] = y;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 5.2 - 0.3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const tex = createSoftParticleTexture('rgba(245, 230, 198, 0.92)', 'rgba(176, 148, 96, 0.24)');
    const mat = new THREE.PointsMaterial({
      map: tex,
      size: 0.065,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    return { points, baseY };
  }

  /**
   * Emits a delicate burst of golden dust motes when revealing a card.
   */
  public emitRevealDust(origin: THREE.Vector3, reversed: boolean): void {
    const count = 42;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = origin.x + (Math.random() - 0.5) * 0.55;
      positions[i * 3 + 1] = origin.y + 0.06;
      positions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.85;

      velocities[i * 3] = (Math.random() - 0.5) * 0.45;
      velocities[i * 3 + 1] = 0.35 + Math.random() * 0.65;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const tex = createSoftParticleTexture(
      reversed ? 'rgba(215, 190, 185, 0.95)' : 'rgba(245, 222, 165, 0.95)',
      reversed ? 'rgba(155, 85, 85, 0.3)' : 'rgba(175, 145, 90, 0.3)'
    );
    const mat = new THREE.PointsMaterial({
      map: tex,
      size: 0.095,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.burstParticles.push({ points, velocities, age: 0, maxAge: 1.7 });
  }

  public illuminateChamber(): void {
    gsap.to(this, {
      chamberIllumination: 1.0,
      duration: 1.6,
      ease: 'power2.out',
    });
  }

  public setIntentionEnergy(level: number): void {
    this.intentionEnergy = THREE.MathUtils.clamp(level, 0, 1);
  }

  public transitionCameraForState(state: ReadingState, duration = 1.25): void {
    const preset = CAMERA_PRESETS[state];
    gsap.killTweensOf(this.baseCamPos);
    gsap.killTweensOf(this.baseLookAt);

    gsap.to(this.baseCamPos, {
      x: preset.pos[0],
      y: preset.pos[1],
      z: preset.pos[2],
      duration,
      ease: 'power2.inOut',
    });
    gsap.to(this.baseLookAt, {
      x: preset.lookAt[0],
      y: preset.lookAt[1],
      z: preset.lookAt[2],
      duration,
      ease: 'power2.inOut',
    });

    if (state !== 'REVEALING') {
      this.setFocusSpot(null);
    }
  }

  public setFocusSpot(targetPos: THREE.Vector3 | null): void {
    if (!targetPos) {
      gsap.to(this.focusSpot, { intensity: 0, duration: 0.7, ease: 'power2.out' });
      return;
    }
    gsap.to(this.focusTarget.position, {
      x: targetPos.x,
      y: targetPos.y,
      z: targetPos.z,
      duration: 0.6,
      ease: 'power2.out',
    });
    gsap.to(this.focusSpot, {
      intensity: 6.2,
      duration: 0.85,
      ease: 'power2.out',
    });
  }

  public onTick(cb: (dt: number, elapsed: number) => void): void {
    this.tickCallbacks.push(cb);
  }

  private onPointerMove = (e: PointerEvent): void => {
    this.pointerNorm.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointerNorm.y = (e.clientY / window.innerHeight) * 2 - 1;
  };

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private animate = (): void => {
    this.frameId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // Smooth subtle parallax camera drift
    this.smoothedPointer.x += (this.pointerNorm.x - this.smoothedPointer.x) * 0.045;
    this.smoothedPointer.y += (this.pointerNorm.y - this.smoothedPointer.y) * 0.045;

    this.camera.position.set(
      this.baseCamPos.x + this.smoothedPointer.x * 0.24,
      this.baseCamPos.y - this.smoothedPointer.y * 0.14,
      this.baseCamPos.z
    );
    this.camera.lookAt(this.baseLookAt);

    // Sync overhead warm sanctuary light with chamber illumination
    this.altarKeyLight.intensity = 2.8 * this.chamberIllumination;

    // Organic candle flame shader animation + synchronized beeswax subsurface pulse
    for (const c of this.candles) {
      const t = elapsed + c.phase;
      const flicker =
        1.0 +
        Math.sin(t * 6.1) * 0.068 +
        Math.sin(t * 13.4) * 0.042 +
        Math.cos(t * 20.7) * 0.024;

      c.light.intensity = c.baseIntensity * flicker * this.chamberIllumination;
      c.light.position.x = c.basePos.x + Math.sin(t * 4.9) * 0.013;
      c.light.position.z = c.basePos.z + Math.cos(t * 5.7) * 0.013;

      c.flameMat.uniforms.uTime.value = elapsed;
      c.flameMat.uniforms.uFlicker.value = flicker;

      // Subsurface glow through top beeswax & wet melted pool breathes gently with flame
      c.waxMat.emissiveIntensity = (0.76 + flicker * 0.26) * (0.45 + 0.55 * this.chamberIllumination);
      c.poolMat.emissiveIntensity = (0.62 + flicker * 0.24) * (0.45 + 0.55 * this.chamberIllumination);

      c.innerHalo.material.opacity = (0.58 + flicker * 0.2) * (0.5 + 0.5 * this.chamberIllumination);
      c.outerHalo.material.opacity = (0.34 + flicker * 0.16) * this.chamberIllumination;
    }

    // Obsidian orb subtle breathing + intention hold glow
    const orbPulse = 0.06 + Math.sin(elapsed * 1.4) * 0.02 + this.intentionEnergy * 1.35;
    this.orbGlowMat.emissiveIntensity = orbPulse;
    this.orbRing.rotation.z = elapsed * (0.28 + this.intentionEnergy * 2.2);
    this.orbRing.rotation.y = Math.sin(elapsed * 0.5) * 0.22;
    const ringScale = 1 + this.intentionEnergy * 0.16;
    this.orbRing.scale.setScalar(ringScale);

    // Floating dust motes
    const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const y = this.dustBaseY[i] + Math.sin(elapsed * 0.35 + i * 1.3) * 0.18;
      posAttr.setY(i, y);
    }
    posAttr.needsUpdate = true;
    this.dustPoints.rotation.y = elapsed * 0.018;

    // Rising incense smoke
    for (const s of this.smokeSprites) {
      const cycle = ((elapsed * 0.22 + s.seed) % 1 + 1) % 1;
      s.sprite.position.y = 0.32 + cycle * 1.85;
      s.sprite.position.x = s.baseX + Math.sin(elapsed * 0.9 + s.seed * 6) * (0.04 + cycle * 0.18);
      s.sprite.position.z = s.baseZ + Math.cos(elapsed * 0.7 + s.seed * 4) * (0.02 + cycle * 0.1);
      const scale = 0.2 + cycle * 0.65;
      s.sprite.scale.set(scale, scale, 1);
      s.sprite.material.opacity = Math.sin(cycle * Math.PI) * 0.18 * this.chamberIllumination;
    }

    // Update reveal golden dust bursts
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const b = this.burstParticles[i];
      b.age += dt;
      const pAttr = b.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < pAttr.count; k++) {
        pAttr.setX(k, pAttr.getX(k) + b.velocities[k * 3] * dt);
        pAttr.setY(k, pAttr.getY(k) + b.velocities[k * 3 + 1] * dt);
        pAttr.setZ(k, pAttr.getZ(k) + b.velocities[k * 3 + 2] * dt);
      }
      pAttr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = Math.max(0, (1 - b.age / b.maxAge) * 0.9);
      if (b.age >= b.maxAge) {
        this.scene.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
        this.burstParticles.splice(i, 1);
      }
    }

    for (const cb of this.tickCallbacks) {
      cb(dt, elapsed);
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.dispose();
  }
}
