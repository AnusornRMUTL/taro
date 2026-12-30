import { QuestionCategory, SpreadDefinition } from './types';

export const SPREADS: SpreadDefinition[] = [
  {
    id: 'three-time',
    nameTh: 'อดีต · ปัจจุบัน · อนาคต',
    nameEn: 'Past · Present · Future',
    subtitle: 'ไพ่ 3 ใบ · ดูว่าเรื่องนี้มาจากไหน ตอนนี้เป็นอย่างไร และกำลังจะไปทางไหน',
    cardCount: 3,
    slots: [
      {
        index: 0,
        role: 'past',
        labelTh: 'อดีต',
        labelEn: 'PAST',
        description: 'เรื่องที่ผ่านมาซึ่งยังส่งผลถึงตอนนี้',
        focus: {
          general: 'อะไรในอดีตที่ส่งผลถึงเรื่องนี้',
          love: 'ความรักที่ผ่านมาส่งผลกับตอนนี้อย่างไร',
          career: 'เรื่องงานที่ผ่านมาส่งผลกับตอนนี้อย่างไร',
          finance: 'การใช้เงินที่ผ่านมาส่งผลกับตอนนี้อย่างไร',
          self: 'เรื่องในอดีตที่ยังค้างอยู่ในใจคุณ',
        },
        position3D: [-1.18, -0.22],
      },
      {
        index: 1,
        role: 'present',
        labelTh: 'ปัจจุบัน',
        labelEn: 'PRESENT',
        description: 'สิ่งที่กำลังเกิดขึ้นจริงในตอนนี้',
        focus: {
          general: 'ตอนนี้สถานการณ์เป็นอย่างไร',
          love: 'ความรักของคุณตอนนี้เป็นอย่างไร',
          career: 'งานของคุณตอนนี้เป็นอย่างไร',
          finance: 'การเงินของคุณตอนนี้เป็นอย่างไร',
          self: 'ใจของคุณตอนนี้เป็นอย่างไร',
        },
        position3D: [0, -0.34],
      },
      {
        index: 2,
        role: 'future',
        labelTh: 'อนาคต',
        labelEn: 'FUTURE',
        description: 'แนวโน้มที่จะเกิดขึ้น ถ้ายังเดินไปในทางเดิม',
        focus: {
          general: 'เรื่องนี้มีแนวโน้มจะเป็นอย่างไรต่อไป',
          love: 'ความรักมีแนวโน้มไปทางไหน',
          career: 'งานมีแนวโน้มไปทางไหน',
          finance: 'การเงินมีแนวโน้มไปทางไหน',
          self: 'คุณกำลังจะเติบโตไปในทางไหน',
        },
        position3D: [1.18, -0.22],
      },
    ],
  },
  {
    id: 'three-clarity',
    nameTh: 'สถานการณ์ · สิ่งที่ควรทำ · ผลลัพธ์',
    nameEn: 'Situation · Action · Outcome',
    subtitle: 'ไพ่ 3 ใบ · เหมาะกับคำถามที่ต้องตัดสินใจ ว่าควรทำอย่างไรและผลจะออกมาแบบไหน',
    cardCount: 3,
    slots: [
      {
        index: 0,
        role: 'situation',
        labelTh: 'สถานการณ์',
        labelEn: 'SITUATION',
        description: 'ความจริงของเรื่องที่กำลังเกิดขึ้น',
        focus: {
          general: 'ความจริงของเรื่องนี้คืออะไร',
          love: 'ความจริงของความสัมพันธ์นี้คืออะไร',
          career: 'ความจริงของสถานการณ์งานคืออะไร',
          finance: 'ความจริงของสถานะการเงินคืออะไร',
          self: 'ความจริงในใจคุณคืออะไร',
        },
        position3D: [-1.18, -0.22],
      },
      {
        index: 1,
        role: 'action',
        labelTh: 'สิ่งที่ควรทำ',
        labelEn: 'ACTION',
        description: 'ท่าทีหรือการกระทำที่ช่วยให้เรื่องดีขึ้น',
        focus: {
          general: 'ควรทำอย่างไรกับเรื่องนี้',
          love: 'ควรทำอย่างไรกับความรักนี้',
          career: 'ควรทำอย่างไรในเรื่องงาน',
          finance: 'ควรจัดการเงินอย่างไร',
          self: 'ควรดูแลใจตัวเองอย่างไร',
        },
        position3D: [0, -0.34],
      },
      {
        index: 2,
        role: 'outcome',
        labelTh: 'ผลลัพธ์',
        labelEn: 'OUTCOME',
        description: 'ผลที่น่าจะเกิดขึ้น ถ้าทำตามคำแนะนำ',
        focus: {
          general: 'ผลลัพธ์จะออกมาเป็นอย่างไร',
          love: 'ความรักจะออกมาเป็นอย่างไร',
          career: 'งานจะออกมาเป็นอย่างไร',
          finance: 'การเงินจะออกมาเป็นอย่างไร',
          self: 'คุณจะได้เรียนรู้หรือเติบโตอย่างไร',
        },
        position3D: [1.18, -0.22],
      },
    ],
  },
  {
    id: 'single-daily',
    nameTh: 'ไพ่ใบเดียว',
    nameEn: 'Single Card',
    subtitle: 'ไพ่ 1 ใบ · คำตอบสั้น ตรงประเด็น เหมาะกับคำถามเดียวหรือดูดวงประจำวัน',
    cardCount: 1,
    slots: [
      {
        index: 0,
        role: 'essence',
        labelTh: 'คำตอบของไพ่',
        labelEn: 'ANSWER',
        description: 'ข้อความสำคัญที่สุดสำหรับคุณตอนนี้',
        focus: {
          general: 'สิ่งที่คุณควรรู้ตอนนี้คืออะไร',
          love: 'สิ่งที่ควรรู้เรื่องความรักตอนนี้',
          career: 'สิ่งที่ควรรู้เรื่องงานตอนนี้',
          finance: 'สิ่งที่ควรรู้เรื่องเงินตอนนี้',
          self: 'สิ่งที่ใจคุณต้องการตอนนี้',
        },
        position3D: [0, -0.25],
      },
    ],
  },
];

export const CATEGORY_LABELS: Record<QuestionCategory, { th: string; short: string; en: string }> = {
  general: { th: 'ภาพรวมชีวิต', short: 'ภาพรวม', en: 'General' },
  love: { th: 'ความรักและความสัมพันธ์', short: 'ความรัก', en: 'Love' },
  career: { th: 'การงานและอาชีพ', short: 'การงาน', en: 'Career' },
  finance: { th: 'การเงินและทรัพย์สิน', short: 'การเงิน', en: 'Finance' },
  self: { th: 'จิตใจและการพัฒนาตัวเอง', short: 'จิตใจ', en: 'Inner Self' },
};

export function getSpreadById(id: string): SpreadDefinition {
  return SPREADS.find((s) => s.id === id) ?? SPREADS[0];
}
