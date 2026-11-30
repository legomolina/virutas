import { readPositiveLength } from '../../shared/measurement/read-positive-length.calc';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import type { Identified } from './typed-entry.calc';
import { nextEntryId, readQuantity } from './typed-entry.calc';

/** A Stock entry of a Sheet Job exactly as typed. */
export interface SheetStockEntryTexts {
  readonly length: string;
  readonly width: string;
  readonly quantity: string;
}

/** A Sheet Stock entry as typed on the page, with an id that stays the same while the entry exists. */
export interface TypedSheetStockEntry extends SheetStockEntryTexts, Identified {}

/** A new, empty Sheet Stock entry with an id after the highest in `entries`, so no id is reused. */
export function emptySheetStockEntry(
  entries: readonly TypedSheetStockEntry[],
): TypedSheetStockEntry {
  return { id: nextEntryId(entries), length: '', width: '', quantity: '' };
}

export interface SheetStockEntryErrors {
  readonly length?: 'unreadable' | 'not-positive';
  readonly width?: 'unreadable' | 'not-positive';
  readonly quantity?: 'not-positive-integer';
}

export interface SheetStockEntryReading {
  readonly errors: SheetStockEntryErrors;
  /** Set only when the entry can be used. */
  readonly entry?: {
    readonly lengthMillimetres: number;
    readonly widthMillimetres: number;
    /** How many of this Stock there are; absent means as many as needed. */
    readonly quantity?: number;
  };
}

/**
 * Reads a typed Sheet Stock entry. An empty quantity means as many as needed. A value that cannot
 * be used is reported on its own field, whatever the others hold.
 */
export function readSheetStockEntry(
  texts: SheetStockEntryTexts,
  unitSystem: UnitSystem,
): SheetStockEntryReading {
  const length = readPositiveLength(texts.length, unitSystem);
  const width = readPositiveLength(texts.width, unitSystem);
  const quantity = readQuantity(texts.quantity);

  const errors: SheetStockEntryErrors = {
    ...(length.state === 'error' ? { length: length.error } : {}),
    ...(width.state === 'error' ? { width: width.error } : {}),
    ...(quantity.state === 'error' ? { quantity: 'not-positive-integer' } : {}),
  };

  if (length.state !== 'ok' || width.state !== 'ok' || quantity.state === 'error') {
    return { errors };
  }
  return {
    errors,
    entry: {
      lengthMillimetres: length.millimetres,
      widthMillimetres: width.millimetres,
      ...(quantity.state === 'ok' ? { quantity: quantity.quantity } : {}),
    },
  };
}
