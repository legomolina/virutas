import type { UnitSystem } from '../../shared/measurement/unit-system';

/** The Cut Optimizer settings a job starts from, every length in millimetres. */
export interface CutOptimizerDefaults {
  readonly kerfMillimetres: number;
  readonly trimMillimetres: number;
  readonly minimumOffcutLengthMillimetres: number;
}

const METRIC: CutOptimizerDefaults = {
  kerfMillimetres: 3,
  trimMillimetres: 0,
  minimumOffcutLengthMillimetres: 300,
};

/** Kerf 1/8" and minimum Offcut length 12", at 25.4 mm to the inch. */
const IMPERIAL: CutOptimizerDefaults = {
  kerfMillimetres: 3.175,
  trimMillimetres: 0,
  minimumOffcutLengthMillimetres: 304.8,
};

/** The Kerf, Trim and minimum Offcut length used until the woodworker sets one. */
export function cutOptimizerDefaults(unitSystem: UnitSystem): CutOptimizerDefaults {
  return unitSystem === 'metric' ? METRIC : IMPERIAL;
}

/** How the Cut Optimizer cuts: boards and battens (Linear) or sheet goods (Sheet), see ADR 0007. */
export type CuttingType = 'linear' | 'sheet';

/** The Cutting Type a Cut Optimizer Job starts on until the woodworker chooses one. */
export const DEFAULT_CUTTING_TYPE: CuttingType = 'linear';

export function isCuttingType(value: unknown): value is CuttingType {
  return value === 'linear' || value === 'sheet';
}

/** The Sheet defaults: the Linear ones plus a minimum Offcut Width, which only Sheet has. */
export interface SheetCutOptimizerDefaults extends CutOptimizerDefaults {
  readonly minimumOffcutWidthMillimetres: number;
}

const SHEET_METRIC: SheetCutOptimizerDefaults = {
  ...METRIC,
  minimumOffcutWidthMillimetres: 300,
};

/** Minimum Offcut Width 12", at 25.4 mm to the inch. */
const SHEET_IMPERIAL: SheetCutOptimizerDefaults = {
  ...IMPERIAL,
  minimumOffcutWidthMillimetres: 304.8,
};

/** The Kerf, Trim and minimum Offcut Length and Width a Sheet Job uses until the woodworker sets one. */
export function sheetCutOptimizerDefaults(unitSystem: UnitSystem): SheetCutOptimizerDefaults {
  return unitSystem === 'metric' ? SHEET_METRIC : SHEET_IMPERIAL;
}

/** The Strategy a Job builds its Cutting Plan with until the woodworker chooses one (ADR 0008). */
export const DEFAULT_STRATEGY = 'fewest-stock';

/** The Strategies a Linear Job offers. */
export const LINEAR_STRATEGIES = ['fewest-stock', 'largest-offcut'] as const;

/** The Strategies a Sheet Job offers. */
export const SHEET_STRATEGIES = ['fewest-stock', 'largest-offcut', 'simplest-cutting'] as const;

export type LinearStrategy = (typeof LINEAR_STRATEGIES)[number];

export type SheetStrategy = (typeof SHEET_STRATEGIES)[number];

/** Whether `value` is a Strategy a Linear Job offers. */
export function isLinearStrategy(value: unknown): value is LinearStrategy {
  return (LINEAR_STRATEGIES as readonly unknown[]).includes(value);
}

/** Whether `value` is a Strategy a Sheet Job offers. */
export function isSheetStrategy(value: unknown): value is SheetStrategy {
  return (SHEET_STRATEGIES as readonly unknown[]).includes(value);
}
