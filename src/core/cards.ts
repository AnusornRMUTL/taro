import { MAJOR_00_07 } from './arcana/major-00-07';
import { MAJOR_08_14 } from './arcana/major-08-14';
import { MAJOR_15_21 } from './arcana/major-15-21';
import { TarotCardData } from './types';

export const MAJOR_ARCANA: TarotCardData[] = [...MAJOR_00_07, ...MAJOR_08_14, ...MAJOR_15_21].sort(
  (a, b) => a.id - b.id
);

export function getCardById(id: number): TarotCardData {
  return MAJOR_ARCANA.find((c) => c.id === id) ?? MAJOR_ARCANA[0];
}
