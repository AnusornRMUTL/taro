import { CATEGORY_LABELS } from './spreads';
import {
  CardInterpretation,
  CardTone,
  CompletedReading,
  ElementType,
  PairSynergy,
  PickedCard,
  QuestionCategory,
  ReadingSynthesis,
  SlotRole,
  SpreadDefinition,
  SynthesisPoint,
} from './types';

export const TONE_LABELS: Record<CardTone, string> = {
  positive: 'สัญญาณดี',
  neutral: 'กลางๆ · ขึ้นกับการกระทำ',
  caution: 'ควรระวัง',
};

export function getToneLabel(tone: CardTone): string {
  return TONE_LABELS[tone];
}

const TONE_SCORE: Record<CardTone, number> = { positive: 1, neutral: 0, caution: -1 };

/** Future / outcome cards weigh more in the overall verdict; the past weighs less. */
const SLOT_WEIGHT: Record<SlotRole, number> = {
  past: 0.6,
  present: 1,
  future: 1.4,
  situation: 1,
  action: 1,
  outcome: 1.4,
  essence: 1,
};

/** Which slot's advice matters most when building the "what to do" list. */
const ACTION_PRIORITY: SlotRole[] = ['action', 'present', 'essence', 'situation', 'future', 'outcome', 'past'];

const VERDICTS: Record<QuestionCategory, Record<CardTone, { title: string; text: string }>> = {
  general: {
    positive: {
      title: 'แนวโน้มดี',
      text: 'ภาพรวมเป็นไปในทางที่ดี เรื่องที่ถามมีโอกาสออกมาตามที่หวัง ถ้าลงมือทำอย่างต่อเนื่อง',
    },
    neutral: {
      title: 'กลางๆ ขึ้นอยู่กับการกระทำ',
      text: 'ผลลัพธ์ยังไม่ตายตัว มีทั้งด้านที่ดีและด้านที่ต้องปรับ สิ่งที่คุณเลือกทำต่อจากนี้จะเป็นตัวตัดสิน',
    },
    caution: {
      title: 'ควรระวังและปรับตัว',
      text: 'ช่วงนี้มีอุปสรรคหรือเรื่องที่ต้องระวัง ไม่ได้แปลว่าร้าย แต่เป็นสัญญาณให้ชะลอและแก้จุดอ่อนก่อนเดินหน้า',
    },
  },
  love: {
    positive: {
      title: 'ความรักมีแนวโน้มดี',
      text: 'ความรักช่วงนี้เป็นไปในทางที่ดี มีโอกาสสมหวังหรือความสัมพันธ์แน่นแฟ้นขึ้น ถ้าเปิดใจและสื่อสารกันตรงๆ',
    },
    neutral: {
      title: 'ความรักยังไม่ชัดเจน',
      text: 'ความรักยังอยู่ระหว่างทาง มีทั้งความหวังและเรื่องที่ต้องปรับ ทั้งสองฝ่ายต้องช่วยกันประคองถึงจะไปต่อได้ดี',
    },
    caution: {
      title: 'ความรักต้องระวัง',
      text: 'ความรักช่วงนี้มีปัญหาหรือความไม่ชัดเจนที่ต้องจัดการ ควรใช้เหตุผลมากกว่าอารมณ์ และอย่ารีบตัดสินใจเรื่องหัวใจ',
    },
  },
  career: {
    positive: {
      title: 'การงานมีแนวโน้มดี',
      text: 'งานมีแนวโน้มก้าวหน้า มีโอกาสได้แสดงฝีมือหรือได้รับการยอมรับ เหมาะกับการเดินหน้าเต็มที่',
    },
    neutral: {
      title: 'การงานทรงตัว ต้องปรับบางจุด',
      text: 'งานยังทรงตัว มีโอกาสดีแต่ก็มีเรื่องที่ต้องแก้ ความรอบคอบและการวางแผนจะช่วยให้ไปต่อได้',
    },
    caution: {
      title: 'การงานต้องระวัง',
      text: 'งานช่วงนี้มีอุปสรรคหรือการเปลี่ยนแปลงที่ต้องรับมือ ควรตรวจรายละเอียดให้ดีและเตรียมแผนสำรองไว้',
    },
  },
  finance: {
    positive: {
      title: 'การเงินมีแนวโน้มดี',
      text: 'การเงินมีแนวโน้มคล่องตัวขึ้น มีโอกาสได้ผลตอบแทนจากสิ่งที่ลงแรงไว้ แต่ยังควรออมอย่างสม่ำเสมอ',
    },
    neutral: {
      title: 'การเงินทรงตัว ต้องวางแผน',
      text: 'การเงินยังทรงตัว ไม่ได้แย่แต่ก็ไม่ควรประมาท การคุมรายจ่ายและวางแผนจะช่วยให้มั่นคงขึ้น',
    },
    caution: {
      title: 'การเงินต้องระวัง',
      text: 'การเงินช่วงนี้มีความเสี่ยง ควรระวังรายจ่ายที่ไม่จำเป็น หนี้สิน และการลงทุนในสิ่งที่ยังไม่เข้าใจ',
    },
  },
  self: {
    positive: {
      title: 'จิตใจกำลังเติบโต',
      text: 'ใจของคุณอยู่ในช่วงที่ดี มีพลังและความหวัง เหมาะกับการพัฒนาตัวเองและเริ่มต้นสิ่งใหม่',
    },
    neutral: {
      title: 'จิตใจอยู่ระหว่างปรับตัว',
      text: 'ใจของคุณอยู่ในช่วงเปลี่ยนผ่าน มีทั้งความหวังและความกังวลปนกัน การให้เวลาและเข้าใจตัวเองจะช่วยได้มาก',
    },
    caution: {
      title: 'ใจต้องการการดูแล',
      text: 'ใจของคุณกำลังเหนื่อยหรือมีเรื่องค้างคา ควรดูแลตัวเองให้มากขึ้นก่อนจะแบกรับเรื่องอื่น',
    },
  },
};

const ELEMENT_DOMINANT: Record<ElementType, Record<QuestionCategory, string>> = {
  fire: {
    general: 'ไพ่ธาตุไฟเด่น เรื่องนี้ต้องใช้ความกล้าและการลงมือทำ อย่ารอนานเกินไป',
    love: 'ไพ่ธาตุไฟเด่น ความรักช่วงนี้มีแรงดึงดูดและความเร่าร้อน แต่ระวังใจร้อนหรือทะเลาะกันง่าย',
    career: 'ไพ่ธาตุไฟเด่น งานต้องใช้ความกล้าตัดสินใจและความเป็นผู้นำ เหมาะกับการผลักดันงานให้เดินหน้า',
    finance: 'ไพ่ธาตุไฟเด่น มีโอกาสหาเงินจากการลงมือทำ แต่ระวังการใช้เงินหรือลงทุนแบบใจร้อน',
    self: 'ไพ่ธาตุไฟเด่น คุณมีพลังและแรงผลักดันสูง ควรใช้มันกับเป้าหมายที่สำคัญจริงๆ',
  },
  water: {
    general: 'ไพ่ธาตุน้ำเด่น เรื่องนี้เกี่ยวกับความรู้สึกและความสัมพันธ์มากกว่าเหตุผล ฟังใจตัวเองให้ดี',
    love: 'ไพ่ธาตุน้ำเด่น ความรักช่วงนี้ลึกซึ้งและใช้ความรู้สึกมาก ระวังอ่อนไหวหรือคิดมากเกินไป',
    career: 'ไพ่ธาตุน้ำเด่น เรื่องงานได้รับผลจากอารมณ์และความสัมพันธ์กับคนในที่ทำงาน ควรรักษาน้ำใจกันไว้',
    finance: 'ไพ่ธาตุน้ำเด่น ระวังการใช้เงินตามอารมณ์ และอย่าให้ความเกรงใจทำให้เสียเงิน',
    self: 'ไพ่ธาตุน้ำเด่น ใจของคุณอ่อนไหวและรับรู้ความรู้สึกได้ดี ควรให้เวลากับการดูแลอารมณ์ตัวเอง',
  },
  air: {
    general: 'ไพ่ธาตุลมเด่น เรื่องนี้ต้องใช้ความคิด การสื่อสาร และการตัดสินใจที่ชัดเจน',
    love: 'ไพ่ธาตุลมเด่น ความรักช่วงนี้ขึ้นอยู่กับการพูดคุย การสื่อสารอย่างตรงไปตรงมาจะช่วยได้มาก',
    career: 'ไพ่ธาตุลมเด่น งานต้องใช้การวางแผน การเจรจา และการสื่อสาร ไอเดียของคุณมีค่า',
    finance: 'ไพ่ธาตุลมเด่น ควรตัดสินใจเรื่องเงินด้วยข้อมูลและเหตุผล ศึกษาให้ดีก่อนลงทุน',
    self: 'ไพ่ธาตุลมเด่น ช่วงนี้คุณคิดเยอะ ลองเขียนความคิดออกมาเพื่อให้เห็นภาพชัดขึ้น',
  },
  earth: {
    general: 'ไพ่ธาตุดินเด่น เรื่องนี้ต้องใช้ความอดทนและการวางแผน แล้วผลจะค่อยๆ เห็นเป็นรูปธรรม',
    love: 'ไพ่ธาตุดินเด่น ความรักช่วงนี้เน้นความมั่นคง ความจริงใจ และการวางแผนอนาคตร่วมกัน',
    career: 'ไพ่ธาตุดินเด่น งานต้องใช้ความอดทนและความสม่ำเสมอ ผลงานจะค่อยๆ สะสมเป็นความมั่นคง',
    finance: 'ไพ่ธาตุดินเด่น เหมาะกับการออมและการลงทุนระยะยาว เน้นความมั่นคงมากกว่ากำไรเร็ว',
    self: 'ไพ่ธาตุดินเด่น คุณต้องการความมั่นคงในชีวิต การมีกิจวัตรที่ดีจะช่วยให้ใจสงบ',
  },
};

const ELEMENT_MISSING: Record<ElementType, string> = {
  fire: 'ไม่มีไพ่ธาตุไฟเลย อาจขาดแรงผลักดัน ควรเติมความกล้าลงมือทำ',
  water: 'ไม่มีไพ่ธาตุน้ำเลย อย่าลืมฟังความรู้สึกของตัวเองและคนรอบข้าง',
  air: 'ไม่มีไพ่ธาตุลมเลย ควรถอยมามองภาพรวมด้วยเหตุผลให้มากขึ้น',
  earth: 'ไม่มีไพ่ธาตุดินเลย ควรเปลี่ยนความคิดให้เป็นแผนที่ทำได้จริง',
};

interface KnownPairRule {
  ids: [number, number];
  title: string;
  insight: string;
}

const NOTABLE_PAIRS: KnownPairRule[] = [
  {
    ids: [16, 17],
    title: 'หอคอย + ดวงดาว',
    insight: 'แม้จะมีเรื่องพังหรือเปลี่ยนแปลงกะทันหัน แต่หลังจากนั้นจะมีการฟื้นตัวและความหวังใหม่',
  },
  {
    ids: [13, 19],
    title: 'ความตาย + พระอาทิตย์',
    insight: 'การจบเรื่องเก่าจะนำไปสู่ช่วงเวลาที่สดใสและมีความสุข อย่ากลัวการเปลี่ยนแปลงครั้งนี้',
  },
  {
    ids: [0, 21],
    title: 'ผู้เดินทาง + โลก',
    insight: 'กำลังจบรอบหนึ่งของชีวิต และเริ่มต้นรอบใหม่ที่ใหญ่กว่าเดิม',
  },
  {
    ids: [1, 2],
    title: 'จอมเวท + นักบวชหญิง',
    insight: 'ฟังเสียงใจให้ชัดก่อน แล้วค่อยลงมือทำ ผลจะออกมาดีมาก',
  },
  {
    ids: [3, 4],
    title: 'จักรพรรดินี + จักรพรรดิ',
    insight: 'ความอบอุ่นและความมั่นคงมาคู่กัน เหมาะกับการสร้างครอบครัว ธุรกิจ หรือรากฐานระยะยาว',
  },
  {
    ids: [15, 16],
    title: 'ปีศาจ + หอคอย',
    insight: 'สิ่งที่ผูกมัดคุณอยู่จะถูกทำลายลงอย่างกะทันหัน แม้ตกใจแต่จะได้อิสรภาพคืนมา',
  },
  {
    ids: [18, 19],
    title: 'พระจันทร์ + พระอาทิตย์',
    insight: 'เรื่องที่เคยสับสนหรือถูกปิดบังจะกระจ่างชัด',
  },
  {
    ids: [17, 19],
    title: 'ดวงดาว + พระอาทิตย์',
    insight: 'สัญญาณดีมาก ความหวังที่มีกำลังจะกลายเป็นความสำเร็จ',
  },
  {
    ids: [9, 12],
    title: 'ฤๅษี + คนห้อยหัว',
    insight: 'ย้ำชัดว่าตอนนี้ควรหยุดและคิดทบทวน การรีบร้อนจะไม่ช่วยอะไร',
  },
  {
    ids: [10, 11],
    title: 'กงล้อแห่งโชคชะตา + ความยุติธรรม',
    insight: 'สิ่งที่กำลังเปลี่ยนแปลงตอนนี้เป็นผลจากสิ่งที่คุณทำมา ไม่ใช่เรื่องบังเอิญ',
  },
  {
    ids: [13, 16],
    title: 'ความตาย + หอคอย',
    insight: 'มีการเปลี่ยนแปลงครั้งใหญ่ที่หลีกเลี่ยงไม่ได้ ยิ่งยอมรับเร็ว ยิ่งผ่านไปได้เร็ว',
  },
  {
    ids: [13, 20],
    title: 'ความตาย + การพิพากษา',
    insight: 'การเปลี่ยนแปลงครั้งใหญ่ในชีวิต ปล่อยตัวตนเก่าเพื่อเริ่มบทบาทใหม่',
  },
  {
    ids: [6, 15],
    title: 'คู่รัก + ปีศาจ',
    insight: 'ต้องแยกให้ออกว่ากำลังเลือกด้วยใจจริง หรือเพราะความหลงและความกลัว',
  },
  {
    ids: [7, 8],
    title: 'รถศึก + พละกำลัง',
    insight: 'จะชนะได้ต้องใช้ทั้งความมุ่งมั่นและความใจเย็นควบคู่กัน',
  },
];

function cardSource(c: CardInterpretation): string {
  return `${c.card.nameTh}${c.reversed ? ' (กลับหัว)' : ''} · ${c.slot.labelTh}`;
}

export function interpretCard(
  picked: PickedCard,
  spread: SpreadDefinition,
  category: QuestionCategory
): CardInterpretation {
  const slot = spread.slots[picked.slotIndex];
  const { card, reversed } = picked.instance;
  const reading = (reversed ? card.reversed : card.upright)[category];
  const tone = reversed ? card.toneReversed : card.toneUpright;

  return {
    slot,
    card,
    reversed,
    tone,
    toneLabel: TONE_LABELS[tone],
    essence: reversed ? card.essenceReversed : card.essenceUpright,
    focusQuestion: slot.focus[category],
    keywords: reversed ? card.keywordsReversed : card.keywordsUpright,
    meaning: reading.meaning,
    action: reading.action,
    symbolism: card.symbolism,
  };
}

export function synthesizeReading(
  interpretations: CardInterpretation[],
  category: QuestionCategory,
  question: string
): ReadingSynthesis {
  const elementCounts: Record<ElementType, number> = { fire: 0, water: 0, air: 0, earth: 0 };
  let reversedCount = 0;
  let idSum = 0;
  let weightedScore = 0;
  let totalWeight = 0;
  const cardIds = new Set<number>();

  for (const item of interpretations) {
    elementCounts[item.card.element] += 1;
    if (item.reversed) reversedCount += 1;
    idSum += item.card.id;
    cardIds.add(item.card.id);
    const w = SLOT_WEIGHT[item.slot.role];
    weightedScore += TONE_SCORE[item.tone] * w;
    totalWeight += w;
  }

  // ---- Overall verdict (category-specific wording) ----
  const avgScore = totalWeight > 0 ? weightedScore / totalWeight : 0;
  const verdictTier: CardTone = avgScore >= 0.34 ? 'positive' : avgScore <= -0.34 ? 'caution' : 'neutral';
  const verdict = VERDICTS[category][verdictTier];

  // ---- Elements ----
  const entries = (Object.entries(elementCounts) as Array<[ElementType, number]>).sort((a, b) => b[1] - a[1]);
  const dominantElement = entries[0][1] > 0 && entries[0][1] > entries[1][1] ? entries[0][0] : null;
  const missingElements = (Object.keys(elementCounts) as ElementType[]).filter((el) => elementCounts[el] === 0);

  let elementNarrative: string;
  if (dominantElement) {
    elementNarrative = ELEMENT_DOMINANT[dominantElement][category];
    if (missingElements.length > 0 && interpretations.length >= 3) {
      elementNarrative += ` ส่วน${ELEMENT_MISSING[missingElements[0]]}`;
    }
  } else {
    elementNarrative =
      'ไพ่กระจายอยู่หลายธาตุพอๆ กัน เรื่องนี้ต้องใช้ทั้งเหตุผล ความรู้สึก และการลงมือทำไปพร้อมกัน';
  }

  // ---- Reversed cards ----
  const total = interpretations.length;
  let reversalNarrative: string;
  if (reversedCount === 0) {
    reversalNarrative =
      total === 1
        ? 'ไพ่ออกมาตั้งตรง ความหมายของไพ่แสดงผลออกมาอย่างตรงไปตรงมา'
        : 'ไพ่ทุกใบออกมาตั้งตรง เรื่องต่างๆ เป็นไปอย่างตรงไปตรงมา ไม่มีอะไรซับซ้อนซ่อนอยู่มาก';
  } else if (reversedCount === total) {
    reversalNarrative =
      total === 1
        ? 'ไพ่ออกมากลับหัว แปลว่าเรื่องนี้ยังติดขัดหรือล่าช้า และมักแก้ได้ที่ความคิดหรือการกระทำของตัวเอง'
        : 'ไพ่ทุกใบออกมากลับหัว แปลว่าเรื่องนี้ติดขัดอยู่ข้างในใจมากกว่าภายนอก ต้องแก้ที่ความคิดหรือความรู้สึกของตัวเองก่อน';
  } else {
    reversalNarrative = `มีไพ่กลับหัว ${reversedCount} จาก ${total} ใบ แปลว่ามีบางเรื่องที่ยังติดขัดหรือล่าช้า ให้ดูไพ่ใบที่กลับหัวเป็นจุดที่ต้องแก้ไข`;
  }

  // ---- Fool's journey stage ----
  const avgId = total > 0 ? idSum / total : 0;
  let arcStageTitle: string;
  let arcStageSummary: string;
  if (avgId <= 7) {
    arcStageTitle = 'ไพ่ส่วนใหญ่อยู่ช่วงต้นของเส้นทาง (0–VII)';
    arcStageSummary =
      'เรื่องนี้เกี่ยวกับการเริ่มต้น การเรียนรู้ และการตัดสินใจในชีวิตประจำวัน เป็นเรื่องที่คุณควบคุมได้ค่อนข้างมาก';
  } else if (avgId <= 14) {
    arcStageTitle = 'ไพ่ส่วนใหญ่อยู่ช่วงกลางของเส้นทาง (VIII–XIV)';
    arcStageSummary =
      'เรื่องนี้เกี่ยวกับบทเรียนภายใน ความอดทน และการปรับสมดุล ต้องใช้เวลาและความเข้าใจตัวเอง';
  } else {
    arcStageTitle = 'ไพ่ส่วนใหญ่อยู่ช่วงท้ายของเส้นทาง (XV–XXI)';
    arcStageSummary =
      'เรื่องนี้เป็นจุดเปลี่ยนสำคัญของชีวิต อาจมีการเปลี่ยนแปลงใหญ่ แต่จะนำไปสู่บทใหม่ที่ดีกว่า';
  }

  // ---- Notable pairs ----
  const pairSynergies: PairSynergy[] = NOTABLE_PAIRS.filter(
    (rule) => cardIds.has(rule.ids[0]) && cardIds.has(rule.ids[1])
  ).map((rule) => ({
    cards: [String(rule.ids[0]), String(rule.ids[1])],
    title: rule.title,
    insight: rule.insight,
  }));

  // ---- What to do (category-specific advice, most relevant slot first) ----
  const byPriority = [...interpretations].sort(
    (a, b) => ACTION_PRIORITY.indexOf(a.slot.role) - ACTION_PRIORITY.indexOf(b.slot.role)
  );
  const seen = new Set<string>();
  const doList: SynthesisPoint[] = [];
  for (const c of byPriority) {
    if (seen.has(c.action)) continue;
    seen.add(c.action);
    doList.push({ text: c.action, source: cardSource(c) });
    if (doList.length >= 3) break;
  }

  // ---- What to watch out for ----
  const watchList: SynthesisPoint[] = interpretations
    .filter((c) => c.tone === 'caution')
    .map((c) => ({ text: c.essence, source: cardSource(c) }));

  // ---- Closing ----
  const catShort = CATEGORY_LABELS[category].short;
  const trimmedQ = question.trim();
  const questionRef = trimmedQ ? `สำหรับคำถาม "${trimmedQ}"` : `สำหรับเรื่อง${catShort}`;
  const keyAction = doList[0]?.text ?? '';
  const closingReflection = `${questionRef} ภาพรวมคือ "${verdict.title}" สิ่งที่ควรทำมากที่สุดตอนนี้คือ${keyAction}`;

  return {
    elementCounts,
    dominantElement,
    missingElements,
    reversedCount,
    verdictTier,
    verdictTitle: verdict.title,
    verdictText: verdict.text,
    arcStageTitle,
    arcStageSummary,
    elementNarrative,
    reversalNarrative,
    pairSynergies,
    doList,
    watchList,
    closingReflection,
  };
}

export function buildCompletedReading(params: {
  spread: SpreadDefinition;
  category: QuestionCategory;
  question: string;
  allowReversed: boolean;
  shuffleCount: number;
  entropyFingerprint: string;
  pickedCards: PickedCard[];
}): CompletedReading {
  const ordered = [...params.pickedCards].sort((a, b) => a.slotIndex - b.slotIndex);
  const cards = ordered.map((p) => interpretCard(p, params.spread, params.category));
  const synthesis = synthesizeReading(cards, params.category, params.question);

  return {
    id: `arc-${Date.now()}-${params.entropyFingerprint}`,
    timestamp: Date.now(),
    spreadId: params.spread.id,
    spreadNameTh: params.spread.nameTh,
    category: params.category,
    question: params.question.trim(),
    allowReversed: params.allowReversed,
    shuffleCount: params.shuffleCount,
    entropyFingerprint: params.entropyFingerprint,
    cards,
    synthesis,
  };
}
