import { INCHES_PER_FOOT, MILLIMETRES_PER_INCH } from './length-units';
import {
  APPROXIMATE_MARK,
  formatDecimal,
  type Language,
  roundToSteps,
  type ShownLength,
} from './show-length.calc';
import type { UnitSystem } from './unit-system';

export interface ShowAreaOptions {
  readonly language: Language;
}

const MILLIMETRES_PER_METRE = 1000;

const SQUARE_MILLIMETRES_PER_SQUARE_METRE = MILLIMETRES_PER_METRE * MILLIMETRES_PER_METRE;

const MILLIMETRES_PER_FOOT = MILLIMETRES_PER_INCH * INCHES_PER_FOOT;

const SQUARE_MILLIMETRES_PER_SQUARE_FOOT = MILLIMETRES_PER_FOOT * MILLIMETRES_PER_FOOT;

/** Areas show up to 2 decimals, without trailing zeros: enough for a woodworker's sheet totals. */
const AREA_DECIMALS = 2;

const DECIMAL_BASE = 10;

const AREA_STEPS_PER_UNIT = DECIMAL_BASE ** AREA_DECIMALS;

const AREA_UNITS: Readonly<Record<UnitSystem, { readonly symbol: string; readonly size: number }>> =
  {
    metric: { symbol: 'm²', size: SQUARE_MILLIMETRES_PER_SQUARE_METRE },
    imperial: { symbol: 'ft²', size: SQUARE_MILLIMETRES_PER_SQUARE_FOOT },
  };

/**
 * Shows an area, given in square millimetres, in square metres (Metric) or square feet (Imperial).
 * The text always carries its unit, and is marked with `≈` when the shown value had to be rounded.
 *
 * @throws RangeError when `squareMillimetres` is not a finite number.
 */
export function showArea(
  squareMillimetres: number,
  unitSystem: UnitSystem,
  options: ShowAreaOptions,
): ShownLength {
  if (!Number.isFinite(squareMillimetres)) {
    throw new RangeError('Cannot show an area that is not a finite number of square millimetres');
  }
  const { symbol, size } = AREA_UNITS[unitSystem];
  const { steps, approximate } = roundToSteps(
    Math.abs(squareMillimetres) / size,
    AREA_STEPS_PER_UNIT,
  );
  const value = formatDecimal(steps, AREA_DECIMALS, options.language);
  // An area that rounds to zero shows no sign.
  const sign = squareMillimetres < 0 && steps !== 0 ? '-' : '';
  return { text: `${approximate ? APPROXIMATE_MARK : ''}${sign}${value} ${symbol}`, approximate };
}
