import type { Units } from '../physics';

/** What is remembered from one visit to the next. */
export interface Kept {
  units: Units;
  /** which grid; −1: found out at the start */
  level: number;
}

/** What this text says was kept. Whatever is missing or makes no sense is as on a first visit. */
export function keptIn(text: string | null, levels: number): Kept {
  const kept: Kept = { units: 'metric', level: -1 };
  try {
    const k = JSON.parse(text ?? '{}') as Partial<Kept> | null;
    if (k?.units === 'us') kept.units = 'us';
    if (Number.isInteger(k?.level) && k!.level! >= 0 && k!.level! < levels) kept.level = k!.level!;
  } catch {
    // not something that was written here
  }
  return kept;
}
