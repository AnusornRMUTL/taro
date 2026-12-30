import { MAJOR_ARCANA } from './cards';
import { DeckCardInstance } from './types';

/**
 * Cryptographically fair Fisher-Yates Tarot Deck Service.
 * Uses `crypto.getRandomValues` combined with user ritual entropy
 * (intention hold duration, pointer timing/coordinates, shuffle rhythm)
 * so every pick corresponds strictly to the pre-shuffled physical order.
 */
export class DeckService {
  private deck: DeckCardInstance[] = [];
  private allowReversed = true;
  private shuffleCount = 0;
  private entropyPool: number[] = [];
  private entropyFingerprint = '0000-0000';

  constructor() {
    this.reset(true);
  }

  public reset(allowReversed: boolean): void {
    this.allowReversed = allowReversed;
    this.shuffleCount = 0;
    this.entropyPool = [];
    this.deck = MAJOR_ARCANA.map((card, i) => ({
      card,
      reversed: false,
      deckIndex: i,
    }));
    this.updateFingerprint();
  }

  public setAllowReversed(allowReversed: boolean): void {
    this.allowReversed = allowReversed;
    if (!allowReversed) {
      this.deck.forEach((item) => {
        item.reversed = false;
      });
    }
  }

  /**
   * Absorb user interaction entropy (timings, pointer vectors, intention hold).
   * Mixed purely as XOR perturbation alongside CSPRNG bytes — never reduces
   * cryptographic entropy, only adds user-driven uniqueness.
   */
  public recordEntropy(value: number): void {
    const quantized = Math.floor(Math.abs(value * 1000)) >>> 0;
    this.entropyPool.push(quantized ^ (Math.floor(performance.now() * 100) >>> 0));
    if (this.entropyPool.length > 128) {
      this.entropyPool.shift();
    }
    this.updateFingerprint();
  }

  /**
   * Unbiased random integer in [0, maxExclusive) using rejection sampling
   * on Web Crypto CSPRNG bytes perturbed by user ritual entropy.
   */
  private secureRandomInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    const buf = new Uint32Array(1);
    const maxUint32 = 0xffffffff;
    const limit = maxUint32 - ((maxUint32 + 1) % maxExclusive);
    const poolMix = this.mixEntropyPool();

    let value: number;
    do {
      crypto.getRandomValues(buf);
      value = (buf[0] ^ poolMix) >>> 0;
    } while (value >= limit);

    return value % maxExclusive;
  }

  private mixEntropyPool(): number {
    // FNV-1a 32-bit mix over collected user timing/gesture samples
    let hash = 0x811c9dc5;
    for (let i = 0; i < this.entropyPool.length; i++) {
      hash ^= this.entropyPool[i];
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  private updateFingerprint(): void {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const mixed = (this.mixEntropyPool() ^ buf[0] ^ (this.shuffleCount * 2654435761)) >>> 0;
    const hex = mixed.toString(16).toUpperCase().padStart(8, '0');
    this.entropyFingerprint = `${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
  }

  /**
   * Full Fisher-Yates shuffle + independent 50/50 orientation assignment.
   */
  public shuffle(): void {
    this.recordEntropy(performance.now());
    const n = this.deck.length;

    for (let i = n - 1; i > 0; i--) {
      const j = this.secureRandomInt(i + 1);
      const tmp = this.deck[i];
      this.deck[i] = this.deck[j];
      this.deck[j] = tmp;
    }

    for (let i = 0; i < n; i++) {
      this.deck[i].deckIndex = i;
      if (this.allowReversed) {
        // Flip orientation with unbiased 50% chance using CSPRNG
        this.deck[i].reversed = this.secureRandomInt(2) === 1;
      } else {
        this.deck[i].reversed = false;
      }
    }

    this.shuffleCount += 1;
    this.updateFingerprint();
  }

  /**
   * Traditional 3-pile cut: split deck into 3 packets and place the
   * user-chosen packet (0 = left, 1 = center, 2 = right) on top.
   */
  public cutIntoThree(chosenPileIndex: 0 | 1 | 2): void {
    this.recordEntropy(chosenPileIndex * 7919 + performance.now());
    const n = this.deck.length;
    const p1 = Math.floor(n / 3);
    const p2 = Math.floor((n * 2) / 3);

    const left = this.deck.slice(0, p1);
    const center = this.deck.slice(p1, p2);
    const right = this.deck.slice(p2);

    const piles = [left, center, right];
    const chosen = piles[chosenPileIndex];
    const rest = piles.filter((_, idx) => idx !== chosenPileIndex);

    this.deck = [...chosen, ...rest[0], ...rest[1]].map((item, idx) => ({
      ...item,
      deckIndex: idx,
    }));
    this.updateFingerprint();
  }

  public getCards(): readonly DeckCardInstance[] {
    return this.deck;
  }

  public getCardAt(fanIndex: number): DeckCardInstance {
    return this.deck[fanIndex];
  }

  public getShuffleCount(): number {
    return this.shuffleCount;
  }

  public getEntropyFingerprint(): string {
    return this.entropyFingerprint;
  }
}
