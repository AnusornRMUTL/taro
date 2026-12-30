import { MAJOR_ARCANA } from '../core/cards';
import { DeckService } from '../core/deck';
import { buildCompletedReading, interpretCard } from '../core/interpretation';
import { CATEGORY_LABELS, SPREADS, getSpreadById } from '../core/spreads';
import {
  CardInterpretation,
  CompletedReading,
  ElementType,
  JournalEntry,
  PickedCard,
  QuestionCategory,
  ReadingState,
  ShuffleStyle,
  SpreadDefinition,
} from '../core/types';
import { AudioManager } from '../scene/AudioManager';
import { CardDeck3D } from '../scene/CardDeck3D';
import { SceneManager } from '../scene/SceneManager';
import { getCardImageUrl } from '../textures/cardArt';

const JOURNAL_STORAGE_KEY = 'arcanum_tarot_journal_v1';

const STEP_LABELS: Record<ReadingState, string> = {
  INTRO: 'ปฐมบท',
  SELECT_SPREAD: 'I. เลือกรูปแบบ',
  INTENTION: 'II. ตั้งจิตอธิษฐาน',
  SHUFFLING: 'III. สับสำรับไพ่',
  CUTTING: 'IV. ตัดสำรับ',
  SPREADING: 'V. แผ่สำรับ',
  PICKING: 'V. เลือกไพ่ด้วยตนเอง',
  REVEALING: 'VI. เปิดไพ่ทีละใบ',
  INTERPRETATION: 'VII. คำทำนาย',
};

type ModalKind = null | 'GRIMOIRE' | 'JOURNAL' | 'ABOUT';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class ReadingApp {
  private uiRoot: HTMLElement;
  private sceneMgr: SceneManager;
  private audio: AudioManager;
  private deckService: DeckService;
  private deck3D: CardDeck3D;

  private state: ReadingState = 'INTRO';
  private selectedSpread: SpreadDefinition = SPREADS[0];
  private selectedCategory: QuestionCategory = 'general';
  private questionText = '';
  private allowReversed = true;

  private pickedCards: PickedCard[] = [];
  private latestRevealed: CardInterpretation | null = null;
  private completedReading: CompletedReading | null = null;
  private highlightedSlot: number | null = null;
  private savedCurrentToJournal = false;
  private viewingFromJournal = false;

  // Intention hold state
  private isHoldingIntention = false;
  private intentionProgress = 0;
  private intentionRaf = 0;
  private intentionStartMs = 0;

  // Modals
  private activeModal: ModalKind = null;
  private grimoireSelectedCardId: number | null = null;
  private grimoireCategory: QuestionCategory = 'general';
  private toastMessage: string | null = null;
  private toastTimeout: number | null = null;

  constructor(canvasContainer: HTMLElement, uiRoot: HTMLElement) {
    this.uiRoot = uiRoot;
    this.audio = new AudioManager();
    this.deckService = new DeckService();
    this.sceneMgr = new SceneManager(canvasContainer);

    this.deck3D = new CardDeck3D(this.sceneMgr, this.audio, {
      onDeckClickShuffle: () => {
        void this.performShuffle('overhand');
      },
      onCutPileChosen: (pile) => {
        void this.handleCutPile(pile);
      },
      onCardPicked: (fanIndex) => {
        void this.handleCardPicked(fanIndex);
      },
      onPlacedCardUndo: (slotIndex) => {
        void this.handleUndoPickedCard(slotIndex);
      },
      onRevealCardClick: (slotIndex) => {
        void this.handleRevealSlot(slotIndex);
      },
      onInspectCardClick: (slotIndex) => {
        this.focusInterpretationSlot(slotIndex);
      },
      onPointerEntropy: (val) => {
        this.deckService.recordEntropy(val);
      },
    });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    this.render();
  }

  private transitionTo(next: ReadingState): void {
    this.state = next;
    this.sceneMgr.transitionCameraForState(next);

    switch (next) {
      case 'INTRO':
      case 'SELECT_SPREAD':
      case 'INTENTION':
      case 'SPREADING':
        this.deck3D.setMode('NONE');
        break;
      case 'SHUFFLING':
        this.deck3D.setMode('SHUFFLE');
        break;
      case 'CUTTING':
        this.deck3D.setMode('CUT');
        break;
      case 'PICKING':
        this.deck3D.setMode('PICK');
        break;
      case 'REVEALING':
        this.deck3D.setMode('REVEAL');
        break;
      case 'INTERPRETATION':
        this.deck3D.setMode('INSPECT');
        break;
    }

    this.render();
  }

  private enterChamber(): void {
    this.audio.unlock();
    this.audio.playBellChime(396, 0.14);
    this.sceneMgr.illuminateChamber();
    this.transitionTo('SELECT_SPREAD');
  }

  private startIntentionPhase(): void {
    this.deckService.reset(this.allowReversed);
    this.pickedCards = [];
    this.latestRevealed = null;
    this.completedReading = null;
    this.savedCurrentToJournal = false;
    this.viewingFromJournal = false;
    this.intentionProgress = 0;
    this.sceneMgr.setIntentionEnergy(0);
    this.deck3D.clearSlotMarkers();
    void this.deck3D.arrangeAsStackedDeck(true);
    this.transitionTo('INTENTION');
  }

  private beginIntentionHold(): void {
    if (this.state !== 'INTENTION' || this.isHoldingIntention) return;
    this.audio.unlock();
    this.isHoldingIntention = true;
    this.intentionStartMs = performance.now();
    this.deckService.recordEntropy(this.intentionStartMs);

    const holdDurationMs = 2000;
    const step = (now: number) => {
      if (!this.isHoldingIntention || this.state !== 'INTENTION') return;
      const elapsed = now - this.intentionStartMs;
      this.intentionProgress = Math.min(1, elapsed / holdDurationMs);
      this.sceneMgr.setIntentionEnergy(this.intentionProgress);
      this.updateIntentionButtonDOM();

      if (this.intentionProgress >= 1) {
        this.isHoldingIntention = false;
        this.deckService.recordEntropy(elapsed * 13.7 + now);
        this.audio.playBellChime(528, 0.16);
        window.setTimeout(() => {
          this.sceneMgr.setIntentionEnergy(0);
          this.transitionTo('SHUFFLING');
        }, 280);
        return;
      }
      this.intentionRaf = requestAnimationFrame(step);
    };
    this.intentionRaf = requestAnimationFrame(step);
    this.updateIntentionButtonDOM();
  }

  private endIntentionHold(): void {
    if (!this.isHoldingIntention) return;
    this.isHoldingIntention = false;
    cancelAnimationFrame(this.intentionRaf);
    this.deckService.recordEntropy(performance.now() - this.intentionStartMs);
    if (this.intentionProgress < 1) {
      this.intentionProgress = 0;
      this.sceneMgr.setIntentionEnergy(0);
      this.updateIntentionButtonDOM();
    }
  }

  private updateIntentionButtonDOM(): void {
    const btn = this.uiRoot.querySelector<HTMLButtonElement>('#intention-hold-btn');
    const circle = this.uiRoot.querySelector<SVGCircleElement>('#hold-ring-fill');
    const pct = this.uiRoot.querySelector<HTMLElement>('#hold-pct-text');
    if (btn) btn.classList.toggle('holding', this.isHoldingIntention);
    if (circle) {
      const circumference = 2 * Math.PI * 56;
      circle.style.strokeDasharray = `${circumference}`;
      circle.style.strokeDashoffset = `${circumference * (1 - this.intentionProgress)}`;
    }
    if (pct) {
      pct.textContent =
        this.intentionProgress > 0
          ? `${Math.round(this.intentionProgress * 100)}%`
          : 'กดค้างไว้';
    }
  }

  private async performShuffle(style: ShuffleStyle): Promise<void> {
    if (this.state !== 'SHUFFLING' || this.deck3D.isAnimating()) return;
    this.audio.unlock();
    this.deckService.shuffle();
    this.render();
    await this.deck3D.playShuffleAnimation(style);
    this.render();
  }

  private async proceedToCut(): Promise<void> {
    if (this.state !== 'SHUFFLING' || this.deck3D.isAnimating()) return;
    if (this.deckService.getShuffleCount() === 0) {
      this.deckService.shuffle();
    }
    this.transitionTo('CUTTING');
    await this.deck3D.splitIntoThreePiles();
  }

  private async handleCutPile(pileIndex: 0 | 1 | 2): Promise<void> {
    if (this.state !== 'CUTTING' || this.deck3D.isAnimating()) return;
    this.deckService.cutIntoThree(pileIndex);
    this.deck3D.setMode('NONE');
    await this.deck3D.animateCutReassemble(pileIndex);

    // Bind exact CSPRNG-shuffled order to the 22 physical cards before fanning!
    this.deck3D.syncShuffledOrder(this.deckService.getCards());
    this.deck3D.buildSpreadSlotMarkers(this.selectedSpread);

    this.transitionTo('SPREADING');
    await this.deck3D.spreadIntoFanArc();
    this.transitionTo('PICKING');
  }

  private async handleCardPicked(fanIndex: number): Promise<void> {
    if (this.state !== 'PICKING' || this.deck3D.isAnimating()) return;
    if (this.pickedCards.some((p) => p.fanIndex === fanIndex)) return;

    // Find lowest unoccupied slot index
    const usedSlots = new Set(this.pickedCards.map((p) => p.slotIndex));
    let nextSlot = -1;
    for (let i = 0; i < this.selectedSpread.cardCount; i++) {
      if (!usedSlots.has(i)) {
        nextSlot = i;
        break;
      }
    }
    if (nextSlot === -1) return;

    const instance = this.deckService.getCardAt(fanIndex);
    this.pickedCards.push({
      slotIndex: nextSlot,
      fanIndex,
      instance,
      revealed: false,
    });
    this.render();

    await this.deck3D.moveCardToSlot(fanIndex, nextSlot);

    // Once all slots are filled, automatically move to Reveal phase
    if (this.pickedCards.length >= this.selectedSpread.cardCount) {
      this.deck3D.setMode('NONE');
      await new Promise((r) => setTimeout(r, 380));
      await this.deck3D.sweepUnpickedCardsAway();
      this.transitionTo('REVEALING');
    }
  }

  private async handleUndoPickedCard(slotIndex: number): Promise<void> {
    if (this.state !== 'PICKING' || this.deck3D.isAnimating()) return;
    const idx = this.pickedCards.findIndex((p) => p.slotIndex === slotIndex);
    if (idx === -1) return;
    this.pickedCards.splice(idx, 1);
    this.render();
    await this.deck3D.returnCardToFan(slotIndex);
  }

  private async handleRevealSlot(slotIndex: number): Promise<void> {
    if (this.state !== 'REVEALING' || this.deck3D.isAnimating()) return;
    const picked = this.pickedCards.find((p) => p.slotIndex === slotIndex);
    if (!picked) return;

    if (picked.revealed) {
      this.latestRevealed = interpretCard(picked, this.selectedSpread, this.selectedCategory);
      this.deck3D.highlightSlotCard(slotIndex);
      this.render();
      return;
    }

    picked.revealed = true;
    await this.deck3D.revealSlotCard(slotIndex);
    this.latestRevealed = interpretCard(picked, this.selectedSpread, this.selectedCategory);
    this.render();
  }

  private revealNextUnrevealed(): void {
    const ordered = [...this.pickedCards].sort((a, b) => a.slotIndex - b.slotIndex);
    const next = ordered.find((p) => !p.revealed);
    if (next) {
      void this.handleRevealSlot(next.slotIndex);
    }
  }

  private openFullInterpretation(): void {
    this.completedReading = buildCompletedReading({
      spread: this.selectedSpread,
      category: this.selectedCategory,
      question: this.questionText,
      allowReversed: this.allowReversed,
      shuffleCount: this.deckService.getShuffleCount(),
      entropyFingerprint: this.deckService.getEntropyFingerprint(),
      pickedCards: this.pickedCards,
    });
    this.viewingFromJournal = false;
    this.highlightedSlot = 0;
    this.deck3D.highlightSlotCard(null);
    this.transitionTo('INTERPRETATION');
  }

  private focusInterpretationSlot(slotIndex: number): void {
    this.highlightedSlot = slotIndex;
    this.deck3D.highlightSlotCard(slotIndex);
    this.render();
    const el = this.uiRoot.querySelector(`#detail-slot-${slotIndex}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  private saveReadingToJournal(): void {
    if (!this.completedReading || this.savedCurrentToJournal) return;
    const entries = this.loadJournal();
    const entry: JournalEntry = {
      id: this.completedReading.id,
      timestamp: this.completedReading.timestamp,
      spreadId: this.completedReading.spreadId,
      spreadNameTh: this.completedReading.spreadNameTh,
      category: this.completedReading.category,
      question: this.completedReading.question,
      cardsSummary: this.completedReading.cards.map((c) => ({
        slotLabel: c.slot.labelTh,
        roman: c.card.roman,
        nameTh: c.card.nameTh,
        nameEn: c.card.nameEn,
        reversed: c.reversed,
      })),
      closingReflection: this.completedReading.synthesis.closingReflection,
      entropyFingerprint: this.completedReading.entropyFingerprint,
      reading: this.completedReading,
    };
    entries.unshift(entry);
    localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(entries.slice(0, 30)));
    this.savedCurrentToJournal = true;
    this.showToast('บันทึกคำทำนายลงสมุดบันทึกเรียบร้อยแล้ว');
    this.render();
  }

  /**
   * Returns the saved CompletedReading or reconstructs it cleanly for older
   * journal entries that were stored before full reading snapshots were added.
   */
  private resolveCompletedReadingFromEntry(entry: JournalEntry): CompletedReading {
    if (
      entry.reading &&
      entry.reading.synthesis &&
      typeof entry.reading.synthesis.verdictTitle === 'string' &&
      entry.reading.cards?.length > 0 &&
      typeof entry.reading.cards[0].meaning === 'string'
    ) {
      return entry.reading;
    }

    // Reconstruct from cardsSummary (supports legacy saved entries seamlessly)
    let spread = entry.spreadId ? getSpreadById(entry.spreadId) : undefined;
    if (!spread) {
      spread = SPREADS.find((s) => s.nameTh === entry.spreadNameTh);
    }
    if (!spread) {
      if (entry.cardsSummary.length === 1) {
        spread = getSpreadById('single-daily');
      } else if (entry.cardsSummary[0]?.slotLabel?.includes('สถานการณ์')) {
        spread = getSpreadById('three-clarity');
      } else {
        spread = getSpreadById('three-time');
      }
    }

    const category: QuestionCategory =
      entry.category && CATEGORY_LABELS[entry.category] ? entry.category : 'general';

    const pickedCards: PickedCard[] = entry.cardsSummary.slice(0, spread.cardCount).map((item, idx) => {
      const matched =
        MAJOR_ARCANA.find((c) => c.roman === item.roman) ??
        MAJOR_ARCANA.find((c) => c.nameEn === item.nameEn) ??
        MAJOR_ARCANA[0];
      return {
        slotIndex: idx,
        fanIndex: idx,
        instance: {
          card: matched,
          reversed: Boolean(item.reversed),
          deckIndex: idx,
        },
        revealed: true,
      };
    });

    const rebuilt = buildCompletedReading({
      spread,
      category,
      question: entry.question ?? '',
      allowReversed: true,
      shuffleCount: entry.reading?.shuffleCount ?? 3,
      entropyFingerprint: entry.entropyFingerprint || '0000-0000',
      pickedCards,
    });

    return {
      ...rebuilt,
      id: entry.id,
      timestamp: entry.timestamp,
    };
  }

  private openJournalReading(entryId: string): void {
    const entries = this.loadJournal();
    const found = entries.find((e) => e.id === entryId);
    if (!found) return;

    const reading = this.resolveCompletedReadingFromEntry(found);
    const spread = getSpreadById(reading.spreadId);

    this.audio.unlock();
    this.sceneMgr.illuminateChamber();

    this.selectedSpread = spread;
    this.selectedCategory = reading.category;
    this.completedReading = reading;
    this.savedCurrentToJournal = true;
    this.viewingFromJournal = true;
    this.highlightedSlot = 0;
    this.activeModal = null;

    void this.deck3D.displaySavedReading(
      spread,
      reading.cards.map((c) => ({
        cardId: c.card.id,
        reversed: c.reversed,
        slotIndex: c.slot.index,
      }))
    );

    this.transitionTo('INTERPRETATION');
  }

  private deleteJournalEntry(entryId: string): void {
    const entries = this.loadJournal().filter((e) => e.id !== entryId);
    localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(entries));
    this.showToast('ลบรายการออกจากสมุดบันทึกแล้ว');
    this.render();
  }

  private loadJournal(): JournalEntry[] {
    try {
      const raw = localStorage.getItem(JOURNAL_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as JournalEntry[]) : [];
    } catch {
      return [];
    }
  }

  private async copyReadingSummary(): Promise<void> {
    if (!this.completedReading) return;
    const r = this.completedReading;
    const catInfo = CATEGORY_LABELS[r.category];
    const lines = [
      `🜏 ARCANUM — ${r.spreadNameTh} (หมวด${catInfo.short})`,
      r.question ? `คำถาม: "${r.question}"` : `หมวดที่ดู: ${catInfo.th}`,
      `สรุปภาพรวม: ${r.synthesis.verdictTitle} — ${r.synthesis.verdictText}`,
      '',
      ...r.cards.map(
        (c) =>
          `[${c.slot.labelTh} · ${c.focusQuestion}]\n` +
          `${c.card.roman}. ${c.card.nameTh} (${c.card.nameEn}) — ${c.reversed ? 'กลับหัว' : 'ตั้งตรง'} (${c.toneLabel})\n` +
          `ใจความหลัก: ${c.essence}\n` +
          `คำทำนายด้าน${catInfo.short}: ${c.meaning}\n` +
          `สิ่งที่ควรทำ: ${c.action}\n`
      ),
      `บทสรุป: ${r.synthesis.closingReflection}`,
      `รหัสเอนโทรปี: #${r.entropyFingerprint} (สับ ${r.shuffleCount} ครั้ง)`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      this.showToast('คัดลอกสรุปคำทำนายเรียบร้อยแล้ว');
    } catch {
      this.showToast('ไม่สามารถคัดลอกอัตโนมัติได้ในเบราว์เซอร์นี้');
    }
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    if (this.toastTimeout !== null) clearTimeout(this.toastTimeout);
    this.render();
    this.toastTimeout = window.setTimeout(() => {
      this.toastMessage = null;
      this.render();
    }, 2800);
  }

  private resetForNewReading(): void {
    this.pickedCards = [];
    this.latestRevealed = null;
    this.completedReading = null;
    this.highlightedSlot = null;
    this.savedCurrentToJournal = false;
    this.viewingFromJournal = false;
    this.deck3D.clearSlotMarkers();
    void this.deck3D.arrangeAsStackedDeck(true);
    this.transitionTo('SELECT_SPREAD');
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.activeModal && e.key === 'Escape') {
      this.activeModal = null;
      this.grimoireSelectedCardId = null;
      this.render();
      return;
    }
    if (this.state === 'INTENTION' && e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      this.beginIntentionHold();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (this.state === 'INTENTION' && e.code === 'Space') {
      e.preventDefault();
      this.endIntentionHold();
    }
  };

  private renderTopBar(): string {
    const muted = this.audio.isMuted();
    return `
      <header class="top-bar">
        <button class="brand-mark" data-action="brand-home" title="กลับสู่หน้าตั้งค่าการดูดวง">
          <span class="brand-sigil">🜏</span>
          <span>ARCANUM</span>
        </button>

        ${
          this.state !== 'INTRO'
            ? `<div class="step-indicator"><span>${CATEGORY_LABELS[this.selectedCategory].short}</span> · <strong>${STEP_LABELS[this.state]}</strong></div>`
            : '<div></div>'
        }

        <nav class="nav-actions" aria-label="เมนูข้อมูลและความน่าเชื่อถือ">
          <button class="nav-btn" data-action="open-grimoire">ห้องสมุดไพ่ (22)</button>
          <button class="nav-btn" data-action="open-journal">สมุดบันทึก</button>
          <button class="nav-btn" data-action="open-about">หลักความโปร่งใส</button>
          <button class="nav-btn icon-only" data-action="toggle-mute" title="${muted ? 'เปิดเสียง' : 'ปิดเสียง'}">
            ${muted ? '🔇' : '🔊'}
          </button>
        </nav>
      </header>
    `;
  }

  private renderStage(): string {
    switch (this.state) {
      case 'INTRO':
        return `
          <div class="intro-screen">
            <div class="intro-sigil">🜏</div>
            <h1 class="intro-title">ARCANUM</h1>
            <p class="intro-subtitle">ห้องพยากรณ์ไพ่ทาโรต์สามมิติ · ระบบ Rider–Waite–Smith</p>
            <div class="hairline-divider"></div>
            <p class="intro-quote">“จงสงบจิต ก่อนถามสิ่งที่ซ่อนอยู่”</p>
            <button class="btn-ritual" data-action="enter-chamber">เข้าสู่ห้องพยากรณ์</button>
            <p class="intro-footnote">
              สับไพ่และเลือกไพ่ด้วยมือของคุณเอง · คำทำนายเข้าใจง่าย ตรงตามหมวดที่ถาม<br/>
              ไพ่เป็นกระจกสะท้อนสติปัญญา มิใช่คำพิพากษาชะตาชีวิต
            </p>
          </div>
        `;

      case 'SELECT_SPREAD': {
        const spreadCards = SPREADS.map(
          (s) => `
            <button class="spread-option ${this.selectedSpread.id === s.id ? 'active' : ''}" data-select-spread="${s.id}">
              <div class="spread-count">${s.cardCount} ${s.cardCount === 1 ? 'CARD' : 'CARDS'} · ${s.nameEn}</div>
              <div class="spread-name">${s.nameTh}</div>
              <div class="spread-desc">${s.subtitle}</div>
            </button>
          `
        ).join('');

        const catPills = (Object.keys(CATEGORY_LABELS) as QuestionCategory[])
          .map(
            (cat) => `
            <button class="pill-btn ${this.selectedCategory === cat ? 'active' : ''}" data-select-category="${cat}">
              ${CATEGORY_LABELS[cat].th}
            </button>
          `
          )
          .join('');

        return `
          <section class="setup-panel">
            <h2 class="panel-heading">เลือกรูปแบบและเรื่องที่ต้องการดูดวง</h2>
            <p class="panel-sub">ไพ่ Major Arcana 22 ใบ ภาพต้นฉบับ HD (Rider–Waite–Smith) · แปลความหมายเข้าใจง่ายตรงตามหมวดที่คุณเลือก</p>

            <span class="section-label">1. เลือกรูปแบบการวางไพ่ (Spread)</span>
            <div class="spread-grid">${spreadCards}</div>

            <span class="section-label">2. เลือกหมวดเรื่องที่อยากถาม (คำทำนายจะเจาะจงเรื่องนี้โดยเฉพาะ)</span>
            <div class="category-pills">${catPills}</div>

            <label class="section-label" for="question-field">3. พิมพ์คำถามของคุณ (ไม่บังคับ)</label>
            <input
              id="question-field"
              class="question-input"
              type="text"
              maxlength="140"
              value="${escapeHtml(this.questionText)}"
              placeholder="เช่น งานที่กำลังสมัครไว้มีแนวโน้มเป็นอย่างไร..."
            />

            <div class="setup-footer">
              <label class="toggle-label">
                <input id="reversed-toggle" type="checkbox" ${this.allowReversed ? 'checked' : ''} />
                <span>เปิดใช้ไพ่กลับหัว (ช่วยให้เห็นจุดที่ติดขัดชัดเจนขึ้น)</span>
              </label>
              <button class="btn-ritual" data-action="begin-intention">ดำเนินการตั้งจิต →</button>
            </div>
          </section>
        `;
      }

      case 'INTENTION': {
        const circumference = 2 * Math.PI * 56;
        const offset = circumference * (1 - this.intentionProgress);
        const prompt = this.questionText.trim()
          ? `“${escapeHtml(this.questionText.trim())}”`
          : `ตั้งสมาธิถึงเรื่อง${CATEGORY_LABELS[this.selectedCategory].th}`;

        return `
          <div class="ritual-dock">
            <div class="dock-title">ตั้งจิตอธิษฐานต่อหน้าลูกแก้วออบซิเดียน</div>
            <div class="dock-sub">${prompt} · กดค้างที่ปุ่มด้านล่าง (หรือกดปุ่ม Spacebar ค้าง) ประมาณ 2 วินาที เพื่อรวมสมาธิก่อนสับไพ่</div>
            <div class="intention-hold-wrap">
              <button id="intention-hold-btn" class="hold-orb-btn ${this.isHoldingIntention ? 'holding' : ''}">
                <svg class="hold-progress-svg" viewBox="0 0 124 124">
                  <circle class="hold-progress-track" cx="62" cy="62" r="56"></circle>
                  <circle
                    id="hold-ring-fill"
                    class="hold-progress-fill"
                    cx="62"
                    cy="62"
                    r="56"
                    stroke-dasharray="${circumference}"
                    stroke-dashoffset="${offset}"
                  ></circle>
                </svg>
                <span style="font-size:1.25rem;color:var(--accent-gold-bright);">✦</span>
                <span id="hold-pct-text">${this.intentionProgress > 0 ? `${Math.round(this.intentionProgress * 100)}%` : 'กดค้างไว้'}</span>
              </button>
              <button class="btn-link-subtle" data-action="skip-intention">ข้ามขั้นตอนนี้ไปยังการสับไพ่</button>
            </div>
          </div>
        `;
      }

      case 'SHUFFLING': {
        const count = this.deckService.getShuffleCount();
        const busy = this.deck3D.isAnimating();
        return `
          <div class="ritual-dock">
            <div class="dock-title">สับสำรับไพ่ด้วยตนเอง</div>
            <div class="dock-sub">คลิกที่กองไพ่บนแท่นบูชาหรือเลือกลีลาการสับด้านล่าง (แนะนำอย่างน้อย 3 ครั้งจนกว่าใจจะนิ่ง)</div>
            <div class="dock-actions">
              <button class="btn-ghost" data-shuffle="overhand" ${busy ? 'disabled' : ''}>สับซ้อนมือ (Overhand)</button>
              <button class="btn-ghost" data-shuffle="riffle" ${busy ? 'disabled' : ''}>กรีดสับสองกอง (Riffle)</button>
              <button class="btn-ghost" data-shuffle="wash" ${busy ? 'disabled' : ''}>กวนไพ่บนผ้า (Wash)</button>
              <button class="btn-ritual" data-action="finish-shuffle" ${busy || count < 1 ? 'disabled' : ''}>
                หยุดสับและตัดไพ่ →
              </button>
            </div>
            <div class="entropy-meta">
              สับแล้ว <strong class="entropy-code">${count}</strong> ครั้ง · รหัสการสุ่ม CSPRNG: <span class="entropy-code">#${this.deckService.getEntropyFingerprint()}</span>
            </div>
          </div>
        `;
      }

      case 'CUTTING':
        return `
          <div class="top-prompt-banner">
            <div class="prompt-main">ตัดสำรับไพ่ — คลิกเลือก 1 ใน 3 กองบนแท่นบูชา</div>
            <div class="prompt-hint">ตามธรรมเนียมการตัดไพ่ด้วยมือซ้าย กองที่คุณเลือกจะถูกยกขึ้นไว้บนสุดของสำรับ</div>
          </div>
          <div class="ritual-dock" style="max-width:520px;">
            <div class="dock-actions">
              <button class="btn-ghost" data-cut-pile="0">เลือกกองซ้าย</button>
              <button class="btn-ghost" data-cut-pile="1">เลือกกองกลาง</button>
              <button class="btn-ghost" data-cut-pile="2">เลือกกองขวา</button>
            </div>
          </div>
        `;

      case 'SPREADING':
        return `
          <div class="top-prompt-banner">
            <div class="prompt-main">กำลังแผ่สำรับไพ่ทั้ง 22 ใบลงบนผ้ากำมะหยี่...</div>
          </div>
        `;

      case 'PICKING': {
        const nextSlotIndex = this.pickedCards.length;
        const currentSlot = this.selectedSpread.slots[Math.min(nextSlotIndex, this.selectedSpread.cardCount - 1)];
        const slotPills = this.selectedSpread.slots
          .map((slot) => {
            const filled = this.pickedCards.some((p) => p.slotIndex === slot.index);
            const isCurr = !filled && slot.index === nextSlotIndex;
            return `<span class="slot-pill ${filled ? 'filled' : isCurr ? 'current' : ''}">${slot.labelTh} ${filled ? '✓' : ''}</span>`;
          })
          .join('');

        return `
          <div class="top-prompt-banner">
            <div class="prompt-main">
              คลิกเลือกไพ่ที่ดึงดูดใจคุณ (${this.pickedCards.length} / ${this.selectedSpread.cardCount})
              — ตำแหน่ง${currentSlot.labelTh}: “${currentSlot.focus[this.selectedCategory]}”
            </div>
            <div class="prompt-hint">ไพ่ทุกใบวางตามลำดับจริงที่สับไว้ · คลิกไพ่ที่วางในช่องแล้วหากต้องการคืนเพื่อเลือกใหม่</div>
            <div class="slot-pills-row">${slotPills}</div>
          </div>
        `;
      }

      case 'REVEALING': {
        const revealedCount = this.pickedCards.filter((p) => p.revealed).length;
        const allRevealed = revealedCount >= this.selectedSpread.cardCount;
        const lr = this.latestRevealed;
        const catShort = CATEGORY_LABELS[this.selectedCategory].short;

        const sidePanel = lr
          ? `
            <aside class="reveal-side-panel">
              <div>
                <div class="card-detail-slot">${lr.slot.labelEn} · ตำแหน่ง${lr.slot.labelTh}</div>
                <div class="slot-question-line">${lr.focusQuestion}</div>
                <h3 class="panel-heading" style="margin-bottom:2px;">${lr.card.roman}. ${lr.card.nameTh}</h3>
                <div style="font-family:var(--font-roman);font-size:0.82rem;color:var(--text-ash);letter-spacing:0.12em;">${lr.card.nameEn.toUpperCase()}</div>
                <div class="badge-row">
                  <span class="meta-badge ${lr.reversed ? 'reversed' : 'upright'}">
                    ${lr.reversed ? '↓ ไพ่กลับหัว' : '↑ ไพ่ตั้งตรง'}
                  </span>
                  <span class="meta-badge tone-${lr.tone}">${lr.toneLabel}</span>
                  <span class="meta-badge">${lr.card.elementSymbol} ธาตุ${lr.card.elementTh}</span>
                </div>
                <div class="card-essence-callout">ใจความสำคัญ: ${lr.essence}</div>
                <div style="font-size:0.78rem;color:var(--accent-gold-bright);margin-bottom:4px;">คำทำนายเรื่อง${catShort}:</div>
                <p class="card-detail-text" style="margin-top:0;">${lr.meaning}</p>
                <div class="action-callout"><strong>สิ่งที่ควรทำ:</strong> ${lr.action}</div>
              </div>
              <div style="margin-top:18px;display:flex;flex-direction:column;gap:8px;">
                ${
                  allRevealed
                    ? `<button class="btn-ritual" data-action="open-interpretation">อ่านสรุปคำทำนายทั้งหมด →</button>`
                    : `<button class="btn-ritual" data-action="reveal-next">เปิดไพ่ใบถัดไป (${revealedCount}/${this.selectedSpread.cardCount})</button>`
                }
              </div>
            </aside>
          `
          : '';

        const bottomPrompt = !lr
          ? `
            <div class="ritual-dock" style="max-width:560px;">
              <div class="dock-title">เปิดไพ่ทีละใบเพื่ออ่านคำทำนายเรื่อง${catShort}</div>
              <div class="dock-sub">คลิกที่ไพ่บนแท่นบูชาโดยตรง หรือกดปุ่มด้านล่างเพื่อเปิดตามลำดับตำแหน่ง</div>
              <div class="dock-actions">
                <button class="btn-ritual" data-action="reveal-next">เปิดไพ่ตำแหน่งแรก (${this.selectedSpread.slots[0].labelTh})</button>
              </div>
            </div>
          `
          : '';

        return `${sidePanel}${bottomPrompt}`;
      }

      case 'INTERPRETATION':
        return this.renderInterpretationSheet();
    }
  }

  private renderInterpretationSheet(): string {
    const r = this.completedReading;
    if (!r) return '';

    const catInfo = CATEGORY_LABELS[r.category];
    const syn = r.synthesis;

    const elLabels: Array<{ key: ElementType; label: string; sym: string }> = [
      { key: 'fire', label: 'ธาตุไฟ', sym: '🜂' },
      { key: 'water', label: 'ธาตุน้ำ', sym: '🜄' },
      { key: 'air', label: 'ธาตุลม', sym: '🜁' },
      { key: 'earth', label: 'ธาตุดิน', sym: '🜃' },
    ];
    const totalCards = Math.max(1, r.cards.length);

    const elementBarsHtml = elLabels
      .map((e) => {
        const count = syn.elementCounts[e.key];
        const pct = Math.round((count / totalCards) * 100);
        return `
          <div class="el-row">
            <span>${e.sym} ${e.label}</span>
            <div class="el-track"><div class="el-fill" style="width:${pct}%"></div></div>
            <span style="text-align:right;color:var(--accent-gold-bright);">${count}</span>
          </div>
        `;
      })
      .join('');

    const doListHtml = `
      <div class="guide-card">
        <div class="guide-card-title">✦ สิ่งที่ควรทำตอนนี้ (ด้าน${catInfo.short})</div>
        <ul class="guide-list">
          ${syn.doList
            .map(
              (item) => `
                <li>
                  • ${item.text}
                  <span class="guide-source">จากไพ่${item.source}</span>
                </li>
              `
            )
            .join('')}
        </ul>
      </div>
    `;

    const watchListHtml =
      syn.watchList.length > 0
        ? `
          <div class="guide-card watch-card">
            <div class="guide-card-title">⚠ จุดที่ควรระวังเป็นพิเศษ</div>
            <ul class="guide-list">
              ${syn.watchList
                .map(
                  (item) => `
                    <li>
                      • ${item.text}
                      <span class="guide-source">จากไพ่${item.source}</span>
                    </li>
                  `
                )
                .join('')}
            </ul>
          </div>
        `
        : '';

    const synergiesHtml =
      syn.pairSynergies.length > 0
        ? `
          <div class="synergy-list">
            <span class="section-label" style="margin-bottom:4px;">ความหมายพิเศษเมื่อไพ่คู่นี้ขึ้นพร้อมกัน</span>
            ${syn.pairSynergies
              .map((s) => `<div class="synergy-item"><strong>${s.title}:</strong> ${s.insight}</div>`)
              .join('')}
          </div>
        `
        : '';

    const cardsDetailHtml = r.cards
      .map((c) => {
        const imgUrl = getCardImageUrl(c.card.id);
        const isHighlighted = this.highlightedSlot === c.slot.index;
        return `
          <article id="detail-slot-${c.slot.index}" class="card-detail-block ${isHighlighted ? 'active-highlight' : ''}">
            <div class="card-thumb-wrap">
              <img class="card-thumb ${c.reversed ? 'is-reversed' : ''}" src="${imgUrl}" alt="${c.card.nameEn}" />
              <span class="meta-badge ${c.reversed ? 'reversed' : 'upright'}" style="font-size:0.68rem;">
                ${c.reversed ? '↓ กลับหัว' : '↑ ตั้งตรง'}
              </span>
              <span class="meta-badge tone-${c.tone}" style="font-size:0.68rem;">
                ${c.toneLabel}
              </span>
            </div>
            <div class="card-detail-body">
              <div class="card-detail-slot">${c.slot.labelEn} · ตำแหน่ง${c.slot.labelTh}</div>
              <div class="slot-question-line">${c.focusQuestion}</div>
              <h4>${c.card.roman}. ${c.card.nameTh} <span style="font-family:var(--font-roman);font-size:0.86rem;color:var(--text-ash);">(${c.card.nameEn})</span></h4>
              <div class="badge-row" style="margin:6px 0 10px;">
                <span class="meta-badge">${c.card.elementSymbol} ธาตุ${c.card.elementTh}</span>
                <span class="meta-badge">${c.card.astrologySymbol} ${c.card.astrologyTh}</span>
                ${c.keywords.map((k) => `<span class="meta-badge">${k}</span>`).join('')}
              </div>
              <div class="card-essence-callout">ใจความสำคัญ: ${c.essence}</div>
              <div style="font-size:0.8rem;color:var(--accent-gold-bright);margin-bottom:4px;">คำทำนายด้าน${catInfo.short}:</div>
              <p class="card-detail-text" style="margin-top:0;">${c.meaning}</p>
              <div class="action-callout" style="margin-bottom:12px;">
                <strong>คำแนะนำเรื่อง${catInfo.short}:</strong> ${c.action}
              </div>
              <div class="symbolism-list">
                <div style="color:var(--accent-gold-bright);margin-bottom:2px;">จุดสังเกตบนหน้าไพ่ (Rider–Waite–Smith):</div>
                ${c.symbolism.map((s) => `<div>• <strong>${s.motif}:</strong> ${s.meaning}</div>`).join('')}
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    return `
      <section class="interpretation-sheet">
        <div class="folio-header">
          <div>
            <h2 class="folio-title">ผลการดูดวง · ${r.spreadNameTh}</h2>
            <div class="folio-question">
              หมวด${catInfo.th}${r.question ? ` · คำถาม: “${escapeHtml(r.question)}”` : ''}${
                this.viewingFromJournal
                  ? ' <span class="meta-badge upright" style="margin-left:6px;font-style:normal;">ย้อนหลังจากสมุดบันทึก</span>'
                  : ''
              }
            </div>
          </div>
          <div class="folio-audit">
            <div>${new Date(r.timestamp).toLocaleString('th-TH')}</div>
            <div>สับ ${r.shuffleCount} ครั้ง · CSPRNG <span class="entropy-code">#${r.entropyFingerprint}</span></div>
            <div>คลิกที่ไพ่ 3D ด้านบนเพื่อเลื่อนดูแต่ละตำแหน่ง</div>
          </div>
        </div>

        <div class="verdict-banner tone-${syn.verdictTier}">
          <div class="verdict-kicker">สรุปคำตอบหมวด${catInfo.short}</div>
          <div class="verdict-heading">${syn.verdictTitle}</div>
          <p class="verdict-desc">${syn.verdictText}</p>
        </div>

        <div class="action-watch-grid">
          ${doListHtml}
          ${watchListHtml}
        </div>

        <div class="synthesis-box">
          <span class="section-label" style="margin-bottom:4px;">ภาพรวมพลังงานของไพ่ชุดนี้ · ${syn.arcStageTitle}</span>
          <p style="font-size:0.86rem;color:var(--text-ash);line-height:1.6;">${syn.arcStageSummary}</p>
          <div class="synthesis-grid">
            <div style="font-size:0.88rem;line-height:1.7;color:var(--text-ivory);">
              <p style="margin-bottom:8px;">${syn.elementNarrative}</p>
              <p>${syn.reversalNarrative}</p>
            </div>
            <div class="element-bars">${elementBarsHtml}</div>
          </div>
          ${synergiesHtml}
          <div class="closing-quote">${syn.closingReflection}</div>
        </div>

        <div class="cards-detail-list">${cardsDetailHtml}</div>

        <div class="folio-footer">
          <div style="font-size:0.78rem;color:var(--text-ash);">
            หมายเหตุ: ไพ่ทาโรต์ช่วยให้เห็นแนวโน้มและมุมมองที่อาจมองข้าม การตัดสินใจสุดท้ายอยู่ที่ตัวคุณเสมอ
          </div>
          <div class="dock-actions">
            ${
              this.viewingFromJournal
                ? `<button class="btn-ghost" data-action="open-journal">← กลับไปสมุดบันทึก</button>`
                : `<button class="btn-ghost" data-action="save-journal" ${this.savedCurrentToJournal ? 'disabled' : ''}>
                    ${this.savedCurrentToJournal ? '✓ บันทึกแล้ว' : 'บันทึกลงสมุดบันทึก'}
                  </button>`
            }
            <button class="btn-ghost" data-action="copy-summary">คัดลอกคำทำนาย</button>
            <button class="btn-ritual" data-action="new-reading">ดูดวงครั้งใหม่</button>
          </div>
        </div>
      </section>
    `;
  }

  private renderModal(): string {
    if (!this.activeModal) return '';

    if (this.activeModal === 'GRIMOIRE') {
      if (this.grimoireSelectedCardId !== null) {
        const card = MAJOR_ARCANA.find((c) => c.id === this.grimoireSelectedCardId) ?? MAJOR_ARCANA[0];
        const img = getCardImageUrl(card.id);
        const cat = this.grimoireCategory;
        const catInfo = CATEGORY_LABELS[cat];
        const up = card.upright[cat];
        const rev = card.reversed[cat];

        const catTabs = (Object.keys(CATEGORY_LABELS) as QuestionCategory[])
          .map(
            (cKey) => `
              <button class="pill-btn ${cat === cKey ? 'active' : ''}" data-grimoire-cat="${cKey}">
                ${CATEGORY_LABELS[cKey].short}
              </button>
            `
          )
          .join('');

        return `
          <div class="modal-backdrop" data-action="close-modal-backdrop">
            <div class="modal-window">
              <div class="modal-head">
                <h2>${card.roman}. ${card.nameTh} (${card.nameEn})</h2>
                <div style="display:flex;gap:8px;">
                  <button class="btn-ghost" data-action="grimoire-back">← กลับหน้ารวม 22 ใบ</button>
                  <button class="btn-ghost" data-action="close-modal">ปิด</button>
                </div>
              </div>
              <div class="grimoire-detail-layout">
                <div>
                  <img src="${img}" alt="${card.nameEn}" />
                  <div class="badge-row" style="justify-content:center;margin-top:12px;">
                    <span class="meta-badge">${card.elementSymbol} ธาตุ${card.elementTh}</span>
                    <span class="meta-badge">${card.astrologySymbol} ${card.astrologyTh}</span>
                  </div>
                </div>
                <div class="prose-block">
                  <div style="margin-bottom:14px;">
                    <span class="section-label" style="margin-bottom:6px;">เลือกหมวดเพื่อดูความหมายเฉพาะเรื่อง:</span>
                    <div class="category-pills" style="margin-bottom:0;">${catTabs}</div>
                  </div>

                  <h3>↑ เมื่อไพ่ตั้งตรง (ด้าน${catInfo.short})</h3>
                  <div class="card-essence-callout">ใจความหลัก: ${card.essenceUpright}</div>
                  <p>${up.meaning}</p>
                  <div class="action-callout" style="margin-bottom:10px;"><strong>สิ่งที่ควรทำ:</strong> ${up.action}</div>
                  <p style="color:var(--text-ash);font-size:0.84rem;">คำสำคัญ: ${card.keywordsUpright.join(' · ')}</p>

                  <h3>↓ เมื่อไพ่กลับหัว (ด้าน${catInfo.short})</h3>
                  <div class="card-essence-callout">ใจความหลัก: ${card.essenceReversed}</div>
                  <p>${rev.meaning}</p>
                  <div class="action-callout" style="margin-bottom:10px;"><strong>สิ่งที่ควรทำ:</strong> ${rev.action}</div>
                  <p style="color:var(--text-ash);font-size:0.84rem;">คำสำคัญ: ${card.keywordsReversed.join(' · ')}</p>

                  <h3>จุดสังเกตบนหน้าไพ่ (Rider–Waite–Smith)</h3>
                  ${card.symbolism.map((s) => `<p>• <strong>${s.motif}:</strong> ${s.meaning}</p>`).join('')}
                </div>
              </div>
            </div>
          </div>
        `;
      }

      const cardsGrid = MAJOR_ARCANA.map((c) => {
        const img = getCardImageUrl(c.id);
        return `
          <div class="grimoire-card" data-grimoire-card="${c.id}">
            <img src="${img}" alt="${c.nameEn}" loading="lazy" />
            <div class="grimoire-card-title">${c.roman}. ${c.nameTh}</div>
            <div class="grimoire-card-en">${c.nameEn}</div>
          </div>
        `;
      }).join('');

      return `
        <div class="modal-backdrop" data-action="close-modal-backdrop">
          <div class="modal-window">
            <div class="modal-head">
              <h2>ห้องสมุดไพ่ทาโรต์ · Major Arcana (0 – XXI)</h2>
              <button class="btn-ghost" data-action="close-modal">ปิด</button>
            </div>
            <p class="panel-sub">คลิกที่ไพ่แต่ละใบเพื่ออ่านความหมายและคำแนะนำแยกตามหมวด (ภาพรวม · ความรัก · การงาน · การเงิน · จิตใจ)</p>
            <div class="grimoire-grid">${cardsGrid}</div>
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'JOURNAL') {
      const entries = this.loadJournal();
      const body =
        entries.length === 0
          ? `<p class="panel-sub" style="text-align:center;padding:36px 0;">ยังไม่มีประวัติการดูดวงที่บันทึกไว้ เมื่อเปิดไพ่ครบแล้วสามารถกด “บันทึกลงสมุดบันทึก” เพื่อเก็บไว้คลิกดูหน้าสรุปเต็มย้อนหลังได้</p>`
          : `
            <p class="panel-sub" style="margin-bottom:14px;">คลิกที่รายการใดก็ได้เพื่อเปิดหน้าสรุปคำทำนายฉบับเต็มและวางไพ่ชุดนั้นบนแท่น 3D อีกครั้ง</p>
            ${entries
              .map(
                (e) => `
              <div class="journal-item" data-journal-open="${escapeHtml(e.id)}" role="button" tabindex="0">
                <div class="journal-top-row">
                  <div class="journal-meta">
                    ${new Date(e.timestamp).toLocaleString('th-TH')} · ${e.spreadNameTh} · หมวด${CATEGORY_LABELS[e.category]?.short ?? 'ภาพรวม'} · #${e.entropyFingerprint}
                  </div>
                  <div class="journal-item-actions">
                    <span class="journal-open-cta">เปิดอ่านคำทำนายเต็ม →</span>
                    <button class="journal-delete-btn" data-journal-delete="${escapeHtml(e.id)}" title="ลบรายการนี้">ลบ</button>
                  </div>
                </div>
                ${e.question ? `<div style="font-family:var(--font-thai-serif);color:var(--accent-gold-bright);margin-bottom:6px;">“${escapeHtml(e.question)}”</div>` : ''}
                <div class="journal-cards-chips">
                  ${e.cardsSummary
                    .map(
                      (c) =>
                        `<span class="meta-badge ${c.reversed ? 'reversed' : 'upright'}">${c.slotLabel}: ${c.roman}. ${c.nameTh}${c.reversed ? ' (กลับหัว)' : ''}</span>`
                    )
                    .join('')}
                </div>
                <p style="font-size:0.86rem;line-height:1.6;color:var(--text-ivory);">${e.closingReflection}</p>
              </div>
            `
              )
              .join('')}
          `;

      return `
        <div class="modal-backdrop" data-action="close-modal-backdrop">
          <div class="modal-window">
            <div class="modal-head">
              <h2>สมุดบันทึกการดูดวง (เก็บในเครื่องของคุณ)</h2>
              <div style="display:flex;gap:8px;">
                ${entries.length > 0 ? `<button class="btn-ghost" data-action="clear-journal">ล้างประวัติทั้งหมด</button>` : ''}
                <button class="btn-ghost" data-action="close-modal">ปิด</button>
              </div>
            </div>
            ${body}
          </div>
        </div>
      `;
    }

    // ABOUT: RNG transparency & tarot ethics
    return `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-window">
          <div class="modal-head">
            <h2>หลักความโปร่งใสในการสุ่มไพ่และจริยธรรมการพยากรณ์</h2>
            <button class="btn-ghost" data-action="close-modal">ปิด</button>
          </div>
          <div class="prose-block">
            <h3>1. อัลกอริทึมการสับไพ่ที่ยุติธรรมทางคณิตศาสตร์</h3>
            <p>
              ARCANUM แยกตรรกะการสุ่มออกจากแอนิเมชัน 3 มิติอย่างชัดเจน สำรับไพ่ถูกสับด้วยอัลกอริทึม
              <code>Fisher–Yates Shuffle</code> โดยใช้แหล่งเลขสุ่มระดับเข้ารหัสของเบราว์เซอร์ (<code>crypto.getRandomValues</code>)
              ร่วมกับวิธี Rejection Sampling เพื่อกำจัดความคลาดเคลื่อนทางสถิติ ให้ทุกการเรียงสับเปลี่ยนมีโอกาสเกิดขึ้นเท่ากันจริง
            </p>
            <h3>2. การเลือกไพ่ของคุณมีความหมายจริง</h3>
            <p>
              จังหวะการกดตั้งจิต การเคลื่อนไหวเมาส์ระหว่างสับ และกองที่คุณเลือกตัดจะถูกนำมาผสานเป็นค่าเอนโทรปีเสริม
              และเมื่อแผ่ไพ่ทั้ง 22 ใบลงบนแท่นบูชา <strong>ไพ่แต่ละใบในพัดไพ่จะผูกกับตำแหน่งจริงในสำรับที่สับเสร็จแล้ว</strong>
              ระบบไม่มีการสุ่มใหม่ตอนที่คุณคลิก
            </p>
            <h3>3. คำทำนายที่เข้าใจง่ายและตรงหมวด</h3>
            <p>
              ความหมายของไพ่ทุกใบอ้างอิงหลักสัญลักษณ์และธาตุตามระบบ <strong>Rider–Waite–Smith (1909)</strong>
              แต่เรียบเรียงใหม่ด้วยภาษาที่ตรงไปตรงมา แยกความหมายและสิ่งที่ควรทำตามหมวดที่คุณเลือก (ภาพรวม ความรัก การงาน การเงิน และจิตใจ)
            </p>
            <p style="color:var(--accent-gold-bright);">
              “ไพ่ทาโรต์เป็นเครื่องมือช่วยทบทวนตัวเองและมองเห็นทางเลือก ไม่ใช่คำตัดสินชะตากรรมที่เปลี่ยนแปลงไม่ได้”
            </p>
          </div>
        </div>
      </div>
    `;
  }

  private render(): void {
    const activeQuestionInput = this.uiRoot.querySelector<HTMLInputElement>('#question-field');
    if (activeQuestionInput) {
      this.questionText = activeQuestionInput.value;
    }

    const toastHtml = this.toastMessage
      ? `<div class="toast-banner">${escapeHtml(this.toastMessage)}</div>`
      : '';

    this.uiRoot.innerHTML = `
      ${this.renderTopBar()}
      <main class="stage-layer">
        ${this.renderStage()}
      </main>
      ${this.renderModal()}
      ${toastHtml}
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.uiRoot.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.dataset.action;
        if (action === 'close-modal-backdrop' && e.target !== el) return;

        switch (action) {
          case 'brand-home':
            if (this.state !== 'INTRO') this.resetForNewReading();
            break;
          case 'enter-chamber':
            this.enterChamber();
            break;
          case 'begin-intention':
            this.startIntentionPhase();
            break;
          case 'skip-intention':
            this.endIntentionHold();
            this.transitionTo('SHUFFLING');
            break;
          case 'finish-shuffle':
            void this.proceedToCut();
            break;
          case 'reveal-next':
            this.revealNextUnrevealed();
            break;
          case 'open-interpretation':
            this.openFullInterpretation();
            break;
          case 'save-journal':
            this.saveReadingToJournal();
            break;
          case 'copy-summary':
            void this.copyReadingSummary();
            break;
          case 'new-reading':
            this.resetForNewReading();
            break;
          case 'open-grimoire':
            this.activeModal = 'GRIMOIRE';
            this.grimoireCategory = this.selectedCategory;
            this.grimoireSelectedCardId = null;
            this.render();
            break;
          case 'grimoire-back':
            this.grimoireSelectedCardId = null;
            this.render();
            break;
          case 'open-journal':
            this.activeModal = 'JOURNAL';
            this.render();
            break;
          case 'clear-journal':
            localStorage.removeItem(JOURNAL_STORAGE_KEY);
            this.showToast('ล้างสมุดบันทึกเรียบร้อยแล้ว');
            break;
          case 'open-about':
            this.activeModal = 'ABOUT';
            this.render();
            break;
          case 'close-modal':
          case 'close-modal-backdrop':
            this.activeModal = null;
            this.grimoireSelectedCardId = null;
            this.render();
            break;
          case 'toggle-mute':
            this.audio.unlock();
            this.audio.toggleMute();
            this.render();
            break;
        }
      });
    });

    // Spread selection
    this.uiRoot.querySelectorAll<HTMLElement>('[data-select-spread]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedSpread = getSpreadById(el.dataset.selectSpread!);
        this.render();
      });
    });

    // Category selection
    this.uiRoot.querySelectorAll<HTMLElement>('[data-select-category]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedCategory = el.dataset.selectCategory as QuestionCategory;
        this.render();
      });
    });

    // Question input & Reversed toggle
    const qInput = this.uiRoot.querySelector<HTMLInputElement>('#question-field');
    if (qInput) {
      qInput.addEventListener('input', () => {
        this.questionText = qInput.value;
      });
    }
    const revToggle = this.uiRoot.querySelector<HTMLInputElement>('#reversed-toggle');
    if (revToggle) {
      revToggle.addEventListener('change', () => {
        this.allowReversed = revToggle.checked;
      });
    }

    // Intention hold button (pointer down/up/leave)
    const holdBtn = this.uiRoot.querySelector<HTMLButtonElement>('#intention-hold-btn');
    if (holdBtn) {
      holdBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.beginIntentionHold();
      });
      holdBtn.addEventListener('pointerup', () => this.endIntentionHold());
      holdBtn.addEventListener('pointerleave', () => this.endIntentionHold());
      holdBtn.addEventListener('pointercancel', () => this.endIntentionHold());
    }

    // Shuffle buttons
    this.uiRoot.querySelectorAll<HTMLElement>('[data-shuffle]').forEach((el) => {
      el.addEventListener('click', () => {
        void this.performShuffle(el.dataset.shuffle as ShuffleStyle);
      });
    });

    // Cut pile fallback buttons
    this.uiRoot.querySelectorAll<HTMLElement>('[data-cut-pile]').forEach((el) => {
      el.addEventListener('click', () => {
        const pile = Number(el.dataset.cutPile) as 0 | 1 | 2;
        void this.handleCutPile(pile);
      });
    });

    // Grimoire card items & category switcher
    this.uiRoot.querySelectorAll<HTMLElement>('[data-grimoire-card]').forEach((el) => {
      el.addEventListener('click', () => {
        this.grimoireSelectedCardId = Number(el.dataset.grimoireCard);
        this.render();
      });
    });
    this.uiRoot.querySelectorAll<HTMLElement>('[data-grimoire-cat]').forEach((el) => {
      el.addEventListener('click', () => {
        this.grimoireCategory = el.dataset.grimoireCat as QuestionCategory;
        this.render();
      });
    });

    // Journal entry click -> reopen full interpretation view + 3D cards
    this.uiRoot.querySelectorAll<HTMLElement>('[data-journal-delete]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.journalDelete;
        if (id) this.deleteJournalEntry(id);
      });
    });

    this.uiRoot.querySelectorAll<HTMLElement>('[data-journal-open]').forEach((item) => {
      item.addEventListener('click', () => {
        const id = item.dataset.journalOpen;
        if (id) this.openJournalReading(id);
      });
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const id = item.dataset.journalOpen;
          if (id) this.openJournalReading(id);
        }
      });
    });
  }
}
