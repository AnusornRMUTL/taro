import gsap from 'gsap';
import * as THREE from 'three';
import { getCardById } from '../core/cards';
import { DeckCardInstance, ShuffleStyle, SpreadDefinition } from '../core/types';
import {
  getCardBackTextures,
  getCardFrontRoughnessMap,
  loadCardFrontTexture,
} from '../textures/cardArt';
import { AudioManager } from './AudioManager';
import { SceneManager } from './SceneManager';

const CARD_WIDTH = 0.72;
const CARD_HEIGHT = 1.24;
const CARD_THICKNESS = 0.012;
const CARD_CORNER_RADIUS = 0.058;
const TABLE_TOP_Y = 0.016;

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w * 0.45, h * 0.45);
  const shape = new THREE.Shape();

  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  return shape;
}

/**
 * Rounded-corner planar face with exact [0..1] UVs matching PlaneGeometry.
 */
function createRoundedFaceGeometry(
  width: number,
  height: number,
  radius: number,
  curveSegments = 18
): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(width, height, radius);
  const geo = new THREE.ShapeGeometry(shape, curveSegments);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, (x + width / 2) / width, (y + height / 2) / height);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Rounded-corner 3D beveled card body lying flat in the XZ plane.
 */
function createRoundedCardBodyGeometry(
  width: number,
  height: number,
  thickness: number,
  radius: number
): THREE.ExtrudeGeometry {
  const bevel = 0.0022;
  const innerDepth = Math.max(0.002, thickness - bevel * 2);
  const innerShape = createRoundedRectShape(
    width - bevel * 2 - 0.003,
    height - bevel * 2 - 0.003,
    Math.max(0.01, radius - bevel)
  );
  const geo = new THREE.ExtrudeGeometry(innerShape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 18,
  });
  geo.translate(0, 0, -innerDepth / 2);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Thin rounded rectangular border ring for hover aura & altar spread slot markers.
 */
function createRoundedFrameRingGeometry(
  outerWidth: number,
  outerHeight: number,
  outerRadius: number,
  borderThickness: number
): THREE.ShapeGeometry {
  const outer = createRoundedRectShape(outerWidth, outerHeight, outerRadius);
  const iw = outerWidth - borderThickness * 2;
  const ih = outerHeight - borderThickness * 2;
  const ir = Math.max(0.008, outerRadius - borderThickness);
  const hole = new THREE.Path();
  const hw = iw / 2;
  const hh = ih / 2;

  hole.moveTo(-hw + ir, -hh);
  hole.lineTo(hw - ir, -hh);
  hole.quadraticCurveTo(hw, -hh, hw, -hh + ir);
  hole.lineTo(hw, hh - ir);
  hole.quadraticCurveTo(hw, hh, hw - ir, hh);
  hole.lineTo(-hw + ir, hh);
  hole.quadraticCurveTo(-hw, hh, -hw, hh - ir);
  hole.lineTo(-hw, -hh + ir);
  hole.quadraticCurveTo(-hw, -hh, -hw + ir, -hh);

  outer.holes.push(hole);
  return new THREE.ShapeGeometry(outer, 18);
}

interface CardMeshUnit {
  /** Stable slot index 0..21 inside the physical deck array */
  fanIndex: number;
  group: THREE.Group;
  frontMesh: THREE.Mesh;
  frontMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  glowMesh: THREE.Mesh;
  glowMat: THREE.MeshBasicMaterial;
  hitMesh: THREE.Mesh;
  baseFanPos: THREE.Vector3;
  baseFanRotY: number;
  pickedSlotIndex: number | null;
  revealed: boolean;
  assignedCard: DeckCardInstance | null;
}

export type DeckInteractionMode = 'NONE' | 'SHUFFLE' | 'CUT' | 'PICK' | 'REVEAL' | 'INSPECT';

export interface DeckInteractionCallbacks {
  onDeckClickShuffle: () => void;
  onCutPileChosen: (pileIndex: 0 | 1 | 2) => void;
  onCardPicked: (fanIndex: number) => void;
  onPlacedCardUndo: (slotIndex: number) => void;
  onRevealCardClick: (slotIndex: number) => void;
  onInspectCardClick: (slotIndex: number) => void;
  onPointerEntropy: (val: number) => void;
}

export class CardDeck3D {
  private sceneMgr: SceneManager;
  private audio: AudioManager;
  private callbacks: DeckInteractionCallbacks;
  private rootGroup: THREE.Group;
  private cards: CardMeshUnit[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private slotMarkers: THREE.Group;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-10, -10);
  private mode: DeckInteractionMode = 'NONE';
  private hoveredCard: CardMeshUnit | null = null;
  private hoveredCutPile: number | null = null;
  private animating = false;
  private currentSpread: SpreadDefinition | null = null;

  constructor(
    sceneMgr: SceneManager,
    audio: AudioManager,
    callbacks: DeckInteractionCallbacks
  ) {
    this.sceneMgr = sceneMgr;
    this.audio = audio;
    this.callbacks = callbacks;

    this.rootGroup = new THREE.Group();
    this.sceneMgr.scene.add(this.rootGroup);

    this.slotMarkers = new THREE.Group();
    this.sceneMgr.scene.add(this.slotMarkers);

    this.buildCardMeshes(22);
    this.arrangeAsStackedDeck(false);

    const dom = this.sceneMgr.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('click', this.onClick);
  }

  private buildCardMeshes(count: number): void {
    const back = getCardBackTextures();
    const frontRoughness = getCardFrontRoughnessMap();

    const edgeGeo = createRoundedCardBodyGeometry(
      CARD_WIDTH,
      CARD_HEIGHT,
      CARD_THICKNESS,
      CARD_CORNER_RADIUS
    );
    const faceGeo = createRoundedFaceGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_CORNER_RADIUS);
    const glowGeo = createRoundedFaceGeometry(
      CARD_WIDTH + 0.07,
      CARD_HEIGHT + 0.07,
      CARD_CORNER_RADIUS + 0.025
    );
    // Slightly wider hit volume for effortless picking on both desktop & touch
    const hitGeo = new THREE.BoxGeometry(CARD_WIDTH * 1.04, 0.06, CARD_HEIGHT * 1.04);

    const backMat = new THREE.MeshStandardMaterial({
      map: back.map,
      roughnessMap: back.roughnessMap,
      roughness: 0.78,
      metalness: 0.25,
    });

    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      group.rotation.order = 'YXZ';

      const rimMat = new THREE.MeshStandardMaterial({
        color: '#8f7749',
        emissive: '#3d3018',
        emissiveIntensity: 0.12,
        roughness: 0.36,
        metalness: 0.82,
      });

      const edgeMesh = new THREE.Mesh(edgeGeo, rimMat);
      edgeMesh.castShadow = true;
      edgeMesh.receiveShadow = true;
      group.add(edgeMesh);

      // +Y face = symmetrical back (visible when rotation.z = 0)
      const backMesh = new THREE.Mesh(faceGeo, backMat);
      backMesh.rotation.x = -Math.PI / 2;
      backMesh.position.y = CARD_THICKNESS / 2 + 0.0008;
      backMesh.receiveShadow = true;
      group.add(backMesh);

      // -Y face = unique engraved front (visible & upright when rotation.z = Math.PI)
      const frontMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughnessMap: frontRoughness,
        roughness: 0.76,
        metalness: 0.18,
      });
      const frontMesh = new THREE.Mesh(faceGeo, frontMat);
      frontMesh.rotation.set(-Math.PI / 2, Math.PI, 0);
      frontMesh.position.y = -(CARD_THICKNESS / 2 + 0.0008);
      frontMesh.receiveShadow = true;
      group.add(frontMesh);

      // Subtle antique-gold / cold-silver hover aura
      const glowMat = new THREE.MeshBasicMaterial({
        color: '#c6ae7e',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const glowMesh = new THREE.Mesh(glowGeo, glowMat);
      glowMesh.rotation.x = -Math.PI / 2;
      glowMesh.position.y = 0;
      group.add(glowMesh);

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.cardUnitIndex = i;
      group.add(hitMesh);

      this.rootGroup.add(group);
      this.hitMeshes.push(hitMesh);

      this.cards.push({
        fanIndex: i,
        group,
        frontMesh,
        frontMat,
        rimMat,
        glowMesh,
        glowMat,
        hitMesh,
        baseFanPos: new THREE.Vector3(),
        baseFanRotY: 0,
        pickedSlotIndex: null,
        revealed: false,
        assignedCard: null,
      });
    }
  }

  public setMode(mode: DeckInteractionMode): void {
    this.mode = mode;
    this.clearHover();
    this.sceneMgr.renderer.domElement.style.cursor = 'default';
  }

  public isAnimating(): boolean {
    return this.animating;
  }

  /**
   * Bind the cryptographically shuffled deck order directly to the 22 physical meshes.
   * Front textures are lazy-loaded only on reveal so shuffling stays instant.
   */
  public syncShuffledOrder(deckCards: readonly DeckCardInstance[]): void {
    for (let i = 0; i < this.cards.length; i++) {
      const unit = this.cards[i];
      unit.assignedCard = deckCards[i] ?? null;
      unit.pickedSlotIndex = null;
      unit.revealed = false;
    }
  }

  public buildSpreadSlotMarkers(spread: SpreadDefinition): void {
    this.clearSlotMarkers();
    this.currentSpread = spread;

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#9c8456',
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const slotRingGeo = createRoundedFrameRingGeometry(
      CARD_WIDTH + 0.085,
      CARD_HEIGHT + 0.085,
      CARD_CORNER_RADIUS + 0.025,
      0.014
    );

    for (const slot of spread.slots) {
      const marker = new THREE.Mesh(slotRingGeo, ringMat);
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(slot.position3D[0], TABLE_TOP_Y - 0.002, slot.position3D[1]);
      this.slotMarkers.add(marker);
    }
  }

  public clearSlotMarkers(): void {
    while (this.slotMarkers.children.length > 0) {
      const child = this.slotMarkers.children[0];
      this.slotMarkers.remove(child);
    }
  }

  public arrangeAsStackedDeck(animate = true, offsetX = 0, offsetZ = 0.12): Promise<void> {
    this.clearHover();
    return new Promise((resolve) => {
      if (!animate) {
        this.cards.forEach((u, i) => {
          u.pickedSlotIndex = null;
          u.revealed = false;
          u.group.visible = true;
          u.group.position.set(offsetX, TABLE_TOP_Y + i * CARD_THICKNESS, offsetZ);
          u.group.rotation.set(0, (Math.random() - 0.5) * 0.025, 0);
          u.glowMat.opacity = 0;
        });
        resolve();
        return;
      }

      this.animating = true;
      const tl = gsap.timeline({
        onComplete: () => {
          this.animating = false;
          resolve();
        },
      });

      this.cards.forEach((u, i) => {
        u.pickedSlotIndex = null;
        u.revealed = false;
        u.group.visible = true;
        tl.to(
          u.group.position,
          {
            x: offsetX,
            y: TABLE_TOP_Y + i * CARD_THICKNESS,
            z: offsetZ,
            duration: 0.65,
            ease: 'power2.inOut',
          },
          i * 0.012
        );
        tl.to(
          u.group.rotation,
          {
            x: 0,
            y: (Math.random() - 0.5) * 0.025,
            z: 0,
            duration: 0.65,
            ease: 'power2.inOut',
          },
          i * 0.012
        );
        tl.to(u.glowMat, { opacity: 0, duration: 0.3 }, 0);
      });
    });
  }

  /**
   * Plays one of the 3 authentic ritual shuffle animations in 3D.
   */
  public playShuffleAnimation(style: ShuffleStyle): Promise<void> {
    if (this.animating) return Promise.resolve();
    this.animating = true;
    this.clearHover();

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          this.animating = false;
          resolve();
        },
      });

      const baseZ = 0.12;

      if (style === 'overhand') {
        this.audio.playOverhandShuffle();
        // Lift 3 successive packets from lower stack and cascade them onto top
        const packets = [
          this.cards.slice(0, 7),
          this.cards.slice(7, 14),
          this.cards.slice(14, 22),
        ];

        packets.forEach((packet, pIdx) => {
          const start = pIdx * 0.24;
          packet.forEach((u, idx) => {
            tl.to(
              u.group.position,
              {
                x: pIdx % 2 === 0 ? -0.95 : 0.95,
                y: TABLE_TOP_Y + 0.42 + idx * CARD_THICKNESS,
                z: baseZ + (pIdx - 1) * 0.08,
                duration: 0.22,
                ease: 'power2.out',
              },
              start
            );
            tl.to(
              u.group.rotation,
              {
                y: pIdx % 2 === 0 ? -0.14 : 0.14,
                z: pIdx % 2 === 0 ? 0.08 : -0.08,
                duration: 0.22,
                ease: 'power2.out',
              },
              start
            );
            tl.to(
              u.group.position,
              {
                x: 0,
                y: TABLE_TOP_Y + ((pIdx * 7 + idx) % 22) * CARD_THICKNESS,
                z: baseZ,
                duration: 0.26,
                ease: 'power2.in',
              },
              start + 0.24
            );
            tl.to(
              u.group.rotation,
              {
                x: 0,
                y: (Math.random() - 0.5) * 0.03,
                z: 0,
                duration: 0.26,
                ease: 'power2.in',
              },
              start + 0.24
            );
          });
        });
      } else if (style === 'riffle') {
        this.audio.playRiffleShuffle();
        const half = Math.floor(this.cards.length / 2);

        // Split into left & right stacks
        this.cards.forEach((u, i) => {
          const isLeft = i < half;
          const localIdx = isLeft ? i : i - half;
          tl.to(
            u.group.position,
            {
              x: isLeft ? -0.68 : 0.68,
              y: TABLE_TOP_Y + localIdx * CARD_THICKNESS + 0.08,
              z: baseZ,
              duration: 0.3,
              ease: 'power2.out',
            },
            0
          );
          tl.to(
            u.group.rotation,
            {
              y: isLeft ? 0.06 : -0.06,
              z: isLeft ? -0.12 : 0.12,
              duration: 0.3,
              ease: 'power2.out',
            },
            0
          );
        });

        // Interleave card by card into center with crisp cascade
        for (let k = 0; k < half; k++) {
          const leftCard = this.cards[k];
          const rightCard = this.cards[half + k];
          const t0 = 0.34 + k * 0.038;

          tl.to(
            leftCard.group.position,
            {
              x: 0,
              y: TABLE_TOP_Y + k * 2 * CARD_THICKNESS,
              z: baseZ,
              duration: 0.22,
              ease: 'power2.in',
            },
            t0
          );
          tl.to(leftCard.group.rotation, { x: 0, y: 0, z: 0, duration: 0.22 }, t0);

          if (rightCard) {
            tl.to(
              rightCard.group.position,
              {
                x: 0,
                y: TABLE_TOP_Y + (k * 2 + 1) * CARD_THICKNESS,
                z: baseZ,
                duration: 0.22,
                ease: 'power2.in',
              },
              t0 + 0.019
            );
            tl.to(rightCard.group.rotation, { x: 0, y: 0, z: 0, duration: 0.22 }, t0 + 0.019);
          }
        }
      } else {
        // WASH: Cards swirl gracefully across the dark velvet cloth and gather back
        this.audio.playWashShuffle();
        this.cards.forEach((u, i) => {
          const angle = (i / this.cards.length) * Math.PI * 2;
          const r = 0.62 + (i % 4) * 0.26;
          const swirlX = Math.cos(angle) * r * 1.4;
          const swirlZ = baseZ + Math.sin(angle) * r * 0.68;

          tl.to(
            u.group.position,
            {
              x: swirlX,
              y: TABLE_TOP_Y + (i % 5) * 0.016,
              z: swirlZ,
              duration: 0.42,
              ease: 'power2.out',
            },
            i * 0.01
          );
          tl.to(
            u.group.rotation,
            {
              y: angle + Math.PI * 0.5,
              duration: 0.42,
              ease: 'power2.out',
            },
            i * 0.01
          );

          // Swirl orbit
          const angle2 = angle + 1.35;
          tl.to(
            u.group.position,
            {
              x: Math.cos(angle2) * r * 1.25,
              z: baseZ + Math.sin(angle2) * r * 0.62,
              duration: 0.36,
              ease: 'sine.inOut',
            },
            0.46 + i * 0.008
          );
          tl.to(
            u.group.rotation,
            {
              y: angle2 + Math.PI * 0.85,
              duration: 0.36,
              ease: 'sine.inOut',
            },
            0.46 + i * 0.008
          );

          // Gather cleanly back into center stack
          tl.to(
            u.group.position,
            {
              x: 0,
              y: TABLE_TOP_Y + i * CARD_THICKNESS,
              z: baseZ,
              duration: 0.42,
              ease: 'power2.inOut',
            },
            0.88 + i * 0.008
          );
          tl.to(
            u.group.rotation,
            {
              x: 0,
              y: (Math.random() - 0.5) * 0.02,
              z: 0,
              duration: 0.42,
              ease: 'power2.inOut',
            },
            0.88 + i * 0.008
          );
        });
      }
    });
  }

  /**
   * Splits deck into 3 clickable piles on the velvet cloth for traditional left-hand cut.
   */
  public splitIntoThreePiles(): Promise<void> {
    this.animating = true;
    this.audio.playCardSlide();
    const p1 = Math.floor(this.cards.length / 3);
    const p2 = Math.floor((this.cards.length * 2) / 3);
    const pileXs = [-1.25, 0, 1.25];

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          this.animating = false;
          resolve();
        },
      });

      this.cards.forEach((u, i) => {
        const pileIdx = i < p1 ? 0 : i < p2 ? 1 : 2;
        const localIdx = pileIdx === 0 ? i : pileIdx === 1 ? i - p1 : i - p2;

        tl.to(
          u.group.position,
          {
            x: pileXs[pileIdx],
            y: TABLE_TOP_Y + localIdx * CARD_THICKNESS,
            z: 0.14,
            duration: 0.55,
            ease: 'power2.out',
          },
          pileIdx * 0.08
        );
        tl.to(
          u.group.rotation,
          {
            x: 0,
            y: (pileIdx - 1) * -0.04,
            z: 0,
            duration: 0.55,
          },
          pileIdx * 0.08
        );
      });
    });
  }

  public animateCutReassemble(chosenPile: 0 | 1 | 2): Promise<void> {
    this.animating = true;
    this.audio.playCardSlide();
    const p1 = Math.floor(this.cards.length / 3);
    const p2 = Math.floor((this.cards.length * 2) / 3);

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          this.animating = false;
          resolve();
        },
      });

      this.cards.forEach((u, i) => {
        const pileIdx = i < p1 ? 0 : i < p2 ? 1 : 2;
        const isChosen = pileIdx === chosenPile;
        const targetY = isChosen
          ? TABLE_TOP_Y + (15 + (i % 8)) * CARD_THICKNESS
          : TABLE_TOP_Y + (i % 15) * CARD_THICKNESS;

        if (isChosen) {
          tl.to(
            u.group.position,
            { y: TABLE_TOP_Y + 0.52, duration: 0.25, ease: 'power2.out' },
            0
          );
        }
        tl.to(
          u.group.position,
          {
            x: 0,
            y: targetY,
            z: 0.12,
            duration: 0.48,
            ease: 'power2.inOut',
          },
          isChosen ? 0.24 : 0.08
        );
        tl.to(
          u.group.rotation,
          { x: 0, y: 0, z: 0, duration: 0.45 },
          isChosen ? 0.24 : 0.08
        );
      });
    });
  }

  /**
   * Fans all 22 cards in a wide, serene crescent arc across the lower altar
   * so the user can hover and click any card with precision.
   */
  public spreadIntoFanArc(): Promise<void> {
    this.animating = true;
    this.audio.playCardSlide();
    const count = this.cards.length;
    const totalArc = 1.02; // radians across fan
    const radius = 3.85;
    const centerZ = 4.65;

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          this.animating = false;
          resolve();
        },
      });

      this.cards.forEach((u, i) => {
        const t = i / (count - 1) - 0.5; // -0.5 .. +0.5
        const angle = t * totalArc;
        const x = Math.sin(angle) * radius;
        const z = centerZ - Math.cos(angle) * radius;
        const y = TABLE_TOP_Y + 0.008 + i * 0.0065; // Clean z-order stair-step so cards overlap gracefully
        const rotY = -angle;

        u.baseFanPos.set(x, y, z);
        u.baseFanRotY = rotY;
        u.pickedSlotIndex = null;
        u.revealed = false;

        tl.to(
          u.group.position,
          {
            x,
            y,
            z,
            duration: 0.72,
            ease: 'power2.out',
          },
          i * 0.022
        );
        tl.to(
          u.group.rotation,
          {
            x: 0,
            y: rotY,
            z: 0,
            duration: 0.72,
            ease: 'power2.out',
          },
          i * 0.022
        );
      });
    });
  }

  /**
   * Moves a clicked card from the Fan Arc into its target Spread Slot (still face-down).
   */
  public moveCardToSlot(fanIndex: number, slotIndex: number): Promise<void> {
    const unit = this.cards[fanIndex];
    const slot = this.currentSpread?.slots[slotIndex];
    if (!unit || !slot) return Promise.resolve();

    unit.pickedSlotIndex = slotIndex;
    this.clearHover();
    this.audio.playBellChime(396 + slotIndex * 48, 0.13);

    // Preload Full-HD front texture in the background while card glides to its slot
    if (unit.assignedCard) {
      void loadCardFrontTexture(unit.assignedCard.card.id);
    }

    const [tx, tz] = slot.position3D;

    return new Promise((resolve) => {
      const tl = gsap.timeline({ onComplete: resolve });
      tl.to(unit.group.position, {
        y: TABLE_TOP_Y + 0.65,
        duration: 0.28,
        ease: 'power2.out',
      });
      tl.to(
        unit.group.position,
        {
          x: tx,
          z: tz,
          duration: 0.56,
          ease: 'power2.inOut',
        },
        0.12
      );
      tl.to(
        unit.group.rotation,
        {
          x: 0,
          y: 0,
          z: 0,
          duration: 0.56,
          ease: 'power2.inOut',
        },
        0.12
      );
      tl.to(
        unit.group.position,
        {
          y: TABLE_TOP_Y + 0.02,
          duration: 0.24,
          ease: 'power2.in',
        },
        0.52
      );
      tl.to(unit.glowMat, { opacity: 0.24, duration: 0.35 }, 0.4);
    });
  }

  /**
   * Returns a placed face-down card back to its exact spot in the fan (undo before reveal).
   */
  public returnCardToFan(slotIndex: number): Promise<void> {
    const unit = this.cards.find((c) => c.pickedSlotIndex === slotIndex);
    if (!unit) return Promise.resolve();

    unit.pickedSlotIndex = null;
    this.audio.playCardSlide();

    return new Promise((resolve) => {
      const tl = gsap.timeline({ onComplete: resolve });
      tl.to(unit.group.position, {
        x: unit.baseFanPos.x,
        y: unit.baseFanPos.y,
        z: unit.baseFanPos.z,
        duration: 0.52,
        ease: 'power2.inOut',
      });
      tl.to(
        unit.group.rotation,
        {
          x: 0,
          y: unit.baseFanRotY,
          z: 0,
          duration: 0.52,
          ease: 'power2.inOut',
        },
        0
      );
      tl.to(unit.glowMat, { opacity: 0, duration: 0.25 }, 0);
    });
  }

  /**
   * Sweeps all unpicked cards neatly aside to the dark edge of the altar
   * so only the chosen spread commands full attention.
   */
  public sweepUnpickedCardsAway(): Promise<void> {
    this.animating = true;
    this.audio.playCardSlide();
    let stackIdx = 0;

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          this.animating = false;
          resolve();
        },
      });

      this.cards.forEach((u) => {
        if (u.pickedSlotIndex !== null) return;
        const idx = stackIdx++;
        tl.to(
          u.group.position,
          {
            x: -2.42,
            y: TABLE_TOP_Y + idx * CARD_THICKNESS,
            z: 0.85,
            duration: 0.72,
            ease: 'power2.inOut',
          },
          idx * 0.014
        );
        tl.to(
          u.group.rotation,
          {
            x: 0,
            y: 0.22,
            z: 0,
            duration: 0.72,
            ease: 'power2.inOut',
          },
          idx * 0.014
        );
        tl.to(u.glowMat, { opacity: 0, duration: 0.25 }, 0);
      });
    });
  }

  /**
   * Dramatically reveals a chosen spread card: lazy-loads its engraved front texture,
   * illuminates spotlight, lifts, turns slowly over ~1.15s (applying 180° Y rotation if reversed),
   * emits golden dust burst, and settles back onto the altar.
   */
  public async revealSlotCard(slotIndex: number): Promise<DeckCardInstance | null> {
    const unit = this.cards.find((c) => c.pickedSlotIndex === slotIndex);
    if (!unit || !unit.assignedCard || unit.revealed) {
      return unit?.assignedCard ?? null;
    }

    this.animating = true;
    unit.revealed = true;
    const assigned = unit.assignedCard;

    // Ensure Full-HD Rider-Waite-Smith artwork is loaded before starting the flip
    const frontTex = await loadCardFrontTexture(assigned.card.id);
    unit.frontMat.map = frontTex;
    unit.frontMat.needsUpdate = true;

    this.sceneMgr.setFocusSpot(unit.group.position.clone());
    this.audio.playCardReveal(assigned.reversed);

    const targetRotY = assigned.reversed ? Math.PI : 0;

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          this.animating = false;
          resolve(assigned);
        },
      });

      // Lift smoothly toward camera
      tl.to(unit.group.position, {
        y: TABLE_TOP_Y + 0.56,
        duration: 0.44,
        ease: 'power2.out',
      });

      // Slow dramatic flip along Z (plus 180° Y spin if Reversed)
      tl.to(
        unit.group.rotation,
        {
          z: Math.PI,
          y: targetRotY,
          x: -0.18,
          duration: 0.78,
          ease: 'power2.inOut',
        },
        0.24
      );

      // Emit golden dust burst at peak of reveal
      tl.call(
        () => {
          this.sceneMgr.emitRevealDust(unit.group.position.clone(), assigned.reversed);
        },
        undefined,
        0.66
      );

      // Settle gracefully onto altar with slight tilt for effortless reading
      tl.to(
        unit.group.position,
        {
          y: TABLE_TOP_Y + 0.03,
          duration: 0.42,
          ease: 'power2.inOut',
        },
        0.96
      );
      tl.to(
        unit.group.rotation,
        {
          x: 0,
          duration: 0.42,
          ease: 'power2.inOut',
        },
        0.96
      );
      tl.to(
        unit.glowMat,
        {
          opacity: assigned.reversed ? 0.34 : 0.22,
          duration: 0.4,
        },
        0.8
      );
      if (assigned.reversed) {
        unit.glowMat.color.set('#8c3838');
      } else {
        unit.glowMat.color.set('#c6ae7e');
      }
    });
  }

  public highlightSlotCard(slotIndex: number | null): void {
    for (const u of this.cards) {
      if (u.pickedSlotIndex === null) continue;
      const active = u.pickedSlotIndex === slotIndex;
      gsap.to(u.group.position, {
        y: TABLE_TOP_Y + (active ? 0.14 : 0.03),
        duration: 0.35,
        ease: 'power2.out',
      });
      gsap.to(u.glowMat, {
        opacity: active ? 0.5 : u.revealed ? 0.18 : 0.2,
        duration: 0.3,
      });
    }
  }

  /**
   * Restores a previously saved reading directly onto the 3D altar face-up,
   * stacking unused cards neatly aside so the full Interpretation view matches 3D.
   */
  public async displaySavedReading(
    spread: SpreadDefinition,
    savedCards: Array<{ cardId: number; reversed: boolean; slotIndex: number }>
  ): Promise<void> {
    this.clearHover();
    this.animating = true;
    this.buildSpreadSlotMarkers(spread);

    for (const u of this.cards) {
      gsap.killTweensOf(u.group.position);
      gsap.killTweensOf(u.group.rotation);
      gsap.killTweensOf(u.glowMat);
      u.pickedSlotIndex = null;
      u.revealed = false;
      u.assignedCard = null;
    }

    const textures = await Promise.all(savedCards.map((item) => loadCardFrontTexture(item.cardId)));
    const usedUnitIndices = new Set<number>();

    savedCards.forEach((item, idx) => {
      const unit = this.cards[idx];
      const slot = spread.slots[item.slotIndex];
      if (!unit || !slot) return;

      usedUnitIndices.add(idx);
      const cardData = getCardById(item.cardId);
      unit.assignedCard = {
        card: cardData,
        reversed: item.reversed,
        deckIndex: idx,
      };
      unit.pickedSlotIndex = item.slotIndex;
      unit.revealed = true;
      unit.frontMat.map = textures[idx];
      unit.frontMat.needsUpdate = true;
      unit.glowMat.color.set(item.reversed ? '#8c3838' : '#c6ae7e');

      const [tx, tz] = slot.position3D;
      gsap.to(unit.group.position, {
        x: tx,
        y: TABLE_TOP_Y + 0.03,
        z: tz,
        duration: 0.55,
        ease: 'power2.out',
      });
      gsap.to(unit.group.rotation, {
        x: 0,
        y: item.reversed ? Math.PI : 0,
        z: Math.PI,
        duration: 0.55,
        ease: 'power2.out',
      });
      gsap.to(unit.glowMat, {
        opacity: item.reversed ? 0.34 : 0.22,
        duration: 0.4,
      });
    });

    let stackIdx = 0;
    this.cards.forEach((u, idx) => {
      if (usedUnitIndices.has(idx)) return;
      const sIdx = stackIdx++;
      gsap.to(u.group.position, {
        x: -2.42,
        y: TABLE_TOP_Y + sIdx * CARD_THICKNESS,
        z: 0.85,
        duration: 0.5,
        ease: 'power2.out',
      });
      gsap.to(u.group.rotation, {
        x: 0,
        y: 0.22,
        z: 0,
        duration: 0.5,
        ease: 'power2.out',
      });
      gsap.to(u.glowMat, { opacity: 0, duration: 0.25 });
    });

    this.animating = false;
  }

  private getRaycastHitCard(event: PointerEvent | MouseEvent): CardMeshUnit | null {
    const rect = this.sceneMgr.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.sceneMgr.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length === 0) return null;

    const idx = hits[0].object.userData.cardUnitIndex as number;
    return this.cards[idx] ?? null;
  }

  private getCutPileOfCard(card: CardMeshUnit): 0 | 1 | 2 {
    const p1 = Math.floor(this.cards.length / 3);
    const p2 = Math.floor((this.cards.length * 2) / 3);
    if (card.fanIndex < p1) return 0;
    if (card.fanIndex < p2) return 1;
    return 2;
  }

  private clearHover(): void {
    if (this.hoveredCard) {
      const u = this.hoveredCard;
      this.hoveredCard = null;
      if (this.mode === 'PICK' && u.pickedSlotIndex === null) {
        gsap.to(u.group.position, {
          y: u.baseFanPos.y,
          z: u.baseFanPos.z,
          duration: 0.24,
          ease: 'power2.out',
        });
        gsap.to(u.group.rotation, { x: 0, duration: 0.24 });
        gsap.to(u.glowMat, { opacity: 0, duration: 0.22 });
      } else if (u.pickedSlotIndex !== null && (this.mode === 'REVEAL' || this.mode === 'INSPECT' || this.mode === 'PICK')) {
        gsap.to(u.group.position, { y: TABLE_TOP_Y + 0.03, duration: 0.22 });
      }
    }

    if (this.hoveredCutPile !== null) {
      const oldPile = this.hoveredCutPile;
      this.hoveredCutPile = null;
      this.elevateCutPile(oldPile as 0 | 1 | 2, false);
    }
  }

  private elevateCutPile(pileIdx: 0 | 1 | 2, lifted: boolean): void {
    const p1 = Math.floor(this.cards.length / 3);
    const p2 = Math.floor((this.cards.length * 2) / 3);
    this.cards.forEach((u, i) => {
      const p = i < p1 ? 0 : i < p2 ? 1 : 2;
      if (p !== pileIdx) return;
      const localIdx = p === 0 ? i : p === 1 ? i - p1 : i - p2;
      gsap.to(u.group.position, {
        y: TABLE_TOP_Y + localIdx * CARD_THICKNESS + (lifted ? 0.14 : 0),
        duration: 0.24,
        ease: 'power2.out',
      });
      gsap.to(u.glowMat, {
        opacity: lifted && localIdx === (p === 0 ? p1 - 1 : p === 1 ? p2 - p1 - 1 : this.cards.length - p2 - 1) ? 0.42 : 0,
        duration: 0.22,
      });
    });
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.mode === 'SHUFFLE') {
      this.callbacks.onPointerEntropy(e.clientX * 0.31 + e.clientY * 0.73);
    }
    if (this.animating || this.mode === 'NONE') return;

    const hit = this.getRaycastHitCard(e);
    const dom = this.sceneMgr.renderer.domElement;

    if (this.mode === 'SHUFFLE') {
      dom.style.cursor = hit ? 'pointer' : 'default';
      return;
    }

    if (this.mode === 'CUT') {
      if (hit) {
        const pile = this.getCutPileOfCard(hit);
        dom.style.cursor = 'pointer';
        if (this.hoveredCutPile !== pile) {
          if (this.hoveredCutPile !== null) {
            this.elevateCutPile(this.hoveredCutPile as 0 | 1 | 2, false);
          }
          this.hoveredCutPile = pile;
          this.elevateCutPile(pile, true);
          this.audio.playHoverRustle();
        }
      } else {
        dom.style.cursor = 'default';
        this.clearHover();
      }
      return;
    }

    if (this.mode === 'PICK') {
      if (hit && hit.pickedSlotIndex === null) {
        dom.style.cursor = 'pointer';
        if (this.hoveredCard !== hit) {
          this.clearHover();
          this.hoveredCard = hit;
          this.audio.playHoverRustle();
          gsap.to(hit.group.position, {
            y: hit.baseFanPos.y + 0.16,
            z: hit.baseFanPos.z + 0.1,
            duration: 0.22,
            ease: 'power2.out',
          });
          gsap.to(hit.group.rotation, { x: -0.14, duration: 0.22 });
          hit.glowMat.color.set('#c6ae7e');
          gsap.to(hit.glowMat, { opacity: 0.55, duration: 0.22 });
        }
      } else if (hit && hit.pickedSlotIndex !== null) {
        dom.style.cursor = 'pointer';
        if (this.hoveredCard !== hit) {
          this.clearHover();
          this.hoveredCard = hit;
          gsap.to(hit.group.position, { y: TABLE_TOP_Y + 0.1, duration: 0.2 });
        }
      } else {
        dom.style.cursor = 'default';
        this.clearHover();
      }
      return;
    }

    if (this.mode === 'REVEAL' || this.mode === 'INSPECT') {
      if (hit && hit.pickedSlotIndex !== null) {
        dom.style.cursor = 'pointer';
        if (this.hoveredCard !== hit) {
          this.clearHover();
          this.hoveredCard = hit;
          this.audio.playHoverRustle();
          gsap.to(hit.group.position, { y: TABLE_TOP_Y + 0.12, duration: 0.22 });
        }
      } else {
        dom.style.cursor = 'default';
        this.clearHover();
      }
    }
  };

  private onClick = (e: MouseEvent): void => {
    if (this.animating || this.mode === 'NONE') return;
    const hit = this.getRaycastHitCard(e);
    if (!hit) return;

    if (this.mode === 'SHUFFLE') {
      this.callbacks.onDeckClickShuffle();
    } else if (this.mode === 'CUT') {
      const pile = this.getCutPileOfCard(hit);
      this.clearHover();
      this.callbacks.onCutPileChosen(pile);
    } else if (this.mode === 'PICK') {
      if (hit.pickedSlotIndex === null) {
        this.callbacks.onCardPicked(hit.fanIndex);
      } else {
        this.callbacks.onPlacedCardUndo(hit.pickedSlotIndex);
      }
    } else if (this.mode === 'REVEAL') {
      if (hit.pickedSlotIndex !== null) {
        this.callbacks.onRevealCardClick(hit.pickedSlotIndex);
      }
    } else if (this.mode === 'INSPECT') {
      if (hit.pickedSlotIndex !== null) {
        this.callbacks.onInspectCardClick(hit.pickedSlotIndex);
      }
    }
  };

  public dispose(): void {
    const dom = this.sceneMgr.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('click', this.onClick);
  }
}
