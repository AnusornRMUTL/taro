export type ElementType = 'fire' | 'water' | 'air' | 'earth';

export type QuestionCategory = 'general' | 'love' | 'career' | 'finance' | 'self';

export type ReadingState =
  | 'INTRO'
  | 'SELECT_SPREAD'
  | 'INTENTION'
  | 'SHUFFLING'
  | 'CUTTING'
  | 'SPREADING'
  | 'PICKING'
  | 'REVEALING'
  | 'INTERPRETATION';

export type ShuffleStyle = 'overhand' | 'riffle' | 'wash';

/** Overall signal of a card in a given orientation */
export type CardTone = 'positive' | 'neutral' | 'caution';

/** Plain-language reading of one card, for one category, in one orientation */
export interface CategoryReading {
  /** What the card means for this topic, in simple everyday Thai */
  meaning: string;
  /** One concrete, practical thing to do for this topic */
  action: string;
}

export type CardReadingsByCategory = Record<QuestionCategory, CategoryReading>;

export interface CardSymbolNote {
  motif: string;
  meaning: string;
}

export interface TarotCardData {
  id: number;
  roman: string;
  nameTh: string;
  nameEn: string;
  element: ElementType;
  elementTh: string;
  elementSymbol: string;
  astrologyTh: string;
  astrologySymbol: string;
  /** One-line plain summary of the card */
  essenceUpright: string;
  essenceReversed: string;
  toneUpright: CardTone;
  toneReversed: CardTone;
  keywordsUpright: string[];
  keywordsReversed: string[];
  upright: CardReadingsByCategory;
  reversed: CardReadingsByCategory;
  symbolism: CardSymbolNote[];
}

export interface DeckCardInstance {
  card: TarotCardData;
  reversed: boolean;
  deckIndex: number;
}

export type SlotRole = 'past' | 'present' | 'future' | 'situation' | 'action' | 'outcome' | 'essence';

export interface SpreadSlot {
  index: number;
  role: SlotRole;
  labelTh: string;
  labelEn: string;
  description: string;
  /** The plain question this slot answers, phrased for each category */
  focus: Record<QuestionCategory, string>;
  /** World X/Z offset on the altar table */
  position3D: [number, number];
}

export interface SpreadDefinition {
  id: string;
  nameTh: string;
  nameEn: string;
  subtitle: string;
  cardCount: number;
  slots: SpreadSlot[];
}

export interface PickedCard {
  slotIndex: number;
  fanIndex: number;
  instance: DeckCardInstance;
  revealed: boolean;
}

export interface CardInterpretation {
  slot: SpreadSlot;
  card: TarotCardData;
  reversed: boolean;
  tone: CardTone;
  toneLabel: string;
  essence: string;
  focusQuestion: string;
  keywords: string[];
  meaning: string;
  action: string;
  symbolism: CardSymbolNote[];
}

export interface PairSynergy {
  cards: [string, string];
  title: string;
  insight: string;
}

export interface SynthesisPoint {
  text: string;
  source: string;
}

export interface ReadingSynthesis {
  elementCounts: Record<ElementType, number>;
  dominantElement: ElementType | null;
  missingElements: ElementType[];
  reversedCount: number;
  verdictTier: CardTone;
  verdictTitle: string;
  verdictText: string;
  arcStageTitle: string;
  arcStageSummary: string;
  elementNarrative: string;
  reversalNarrative: string;
  pairSynergies: PairSynergy[];
  doList: SynthesisPoint[];
  watchList: SynthesisPoint[];
  closingReflection: string;
}

export interface CompletedReading {
  id: string;
  timestamp: number;
  spreadId: string;
  spreadNameTh: string;
  category: QuestionCategory;
  question: string;
  allowReversed: boolean;
  shuffleCount: number;
  entropyFingerprint: string;
  cards: CardInterpretation[];
  synthesis: ReadingSynthesis;
}

export interface JournalEntry {
  id: string;
  timestamp: number;
  spreadId?: string;
  spreadNameTh: string;
  category: QuestionCategory;
  question: string;
  cardsSummary: Array<{
    slotLabel: string;
    roman: string;
    nameTh: string;
    nameEn: string;
    reversed: boolean;
  }>;
  closingReflection: string;
  entropyFingerprint: string;
  /** Full reading snapshot so the user can reopen the complete summary later */
  reading?: CompletedReading;
}
