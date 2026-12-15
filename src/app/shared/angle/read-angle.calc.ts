export type ReadAngleError = 'empty' | 'unreadable' | 'out-of-range';

export type ReadAngleResult =
  | { readonly ok: true; readonly degrees: number }
  | { readonly ok: false; readonly error: ReadAngleError };

/** The degrees an angle may take; each bound is inclusive or exclusive as the caller needs. */
export interface AngleRange {
  readonly minimum: number;
  readonly maximum: number;
  readonly minimumInclusive: boolean;
  readonly maximumInclusive: boolean;
}

/** Decimal degrees with `.` or `,` as separator and an optional trailing `°`; a sign is read so it can be rejected. */
const ANGLE = /^(?<sign>-?)\s*(?<value>\d+(?:[.,]\d+)?)\s*°?$/u;

function isWithin(degrees: number, range: AngleRange): boolean {
  const aboveMinimum = range.minimumInclusive ? degrees >= range.minimum : degrees > range.minimum;
  const belowMaximum = range.maximumInclusive ? degrees <= range.maximum : degrees < range.maximum;
  return aboveMinimum && belowMaximum;
}

/**
 * Reads an angle typed in decimal degrees and checks it against the range the caller gives.
 * Anything else is a reading error: `empty`, `unreadable` or `out-of-range`. A negative sign is
 * read only to reject it (`-0` is 0).
 */
export function readAngle(text: string, range: AngleRange): ReadAngleResult {
  const normalised = text.trim();
  if (normalised === '') {
    return { ok: false, error: 'empty' };
  }
  const groups = ANGLE.exec(normalised)?.groups;
  if (groups === undefined) {
    return { ok: false, error: 'unreadable' };
  }
  const degrees = Number(groups['value'].replace(',', '.'));
  if (groups['sign'] === '-' && degrees !== 0) {
    return { ok: false, error: 'out-of-range' };
  }
  if (!isWithin(degrees, range)) {
    return { ok: false, error: 'out-of-range' };
  }
  return { ok: true, degrees };
}
