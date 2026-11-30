import { readPositiveLength } from '../../shared/measurement/read-positive-length.calc';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import type { Identified } from './typed-entry.calc';
import { nextEntryId, readQuantity } from './typed-entry.calc';

/** A Part of a Sheet Job exactly as typed, with whether it Follows Grain. */
export interface SheetCutListEntryTexts {
  readonly name: string;
  readonly length: string;
  readonly width: string;
  readonly quantity: string;
  readonly followsGrain: boolean;
}

/** A Sheet Part as typed on the page, with an id that stays the same while the entry exists. */
export interface TypedSheetCutListEntry extends SheetCutListEntryTexts, Identified {}

/**
 * A new, empty Sheet Part with an id after the highest in `entries`, so no id is reused. It does
 * not Follow Grain, so it may be turned.
 */
export function emptySheetCutListEntry(
  entries: readonly TypedSheetCutListEntry[],
): TypedSheetCutListEntry {
  return {
    id: nextEntryId(entries),
    name: '',
    length: '',
    width: '',
    quantity: '',
    followsGrain: false,
  };
}

export interface SheetCutListEntryErrors {
  readonly length?: 'unreadable' | 'not-positive';
  readonly width?: 'unreadable' | 'not-positive';
  readonly quantity?: 'not-positive-integer';
}

/** A Sheet Part ready for the engine, every measurement in millimetres. */
export interface SheetCutListEntry {
  readonly name?: string;
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
  readonly quantity: number;
  readonly followsGrain: boolean;
}

export interface SheetCutListEntryReading {
  readonly errors: SheetCutListEntryErrors;
  /** Set only when the entry can be used. */
  readonly entry?: SheetCutListEntry;
}

/**
 * Reads a typed Sheet Part. The name is optional; the Length, the Width and the quantity are
 * needed, but an empty one is not an error. A value that cannot be used is reported on its own
 * field, whatever the others hold.
 */
export function readSheetCutListEntry(
  texts: SheetCutListEntryTexts,
  unitSystem: UnitSystem,
): SheetCutListEntryReading {
  const length = readPositiveLength(texts.length, unitSystem);
  const width = readPositiveLength(texts.width, unitSystem);
  const quantity = readQuantity(texts.quantity);

  const errors: SheetCutListEntryErrors = {
    ...(length.state === 'error' ? { length: length.error } : {}),
    ...(width.state === 'error' ? { width: width.error } : {}),
    ...(quantity.state === 'error' ? { quantity: 'not-positive-integer' } : {}),
  };

  if (length.state !== 'ok' || width.state !== 'ok' || quantity.state !== 'ok') {
    return { errors };
  }
  const name = texts.name.trim();
  return {
    errors,
    entry: {
      ...(name === '' ? {} : { name }),
      lengthMillimetres: length.millimetres,
      widthMillimetres: width.millimetres,
      quantity: quantity.quantity,
      followsGrain: texts.followsGrain,
    },
  };
}
