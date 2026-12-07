import { readLength } from '../../shared/measurement/read-length.calc';
import type { ShowLengthOptions } from '../../shared/measurement/show-length.calc';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import { editableLength } from './editable-length';
import type { SheetJobSettingsTexts } from './job-settings.calc';

/** A change of the Unit System the Job's lengths are typed in, and how to write them in the new one. */
export interface UnitSystemChange {
  readonly from: UnitSystem;
  readonly to: UnitSystem;
  readonly options: ShowLengthOptions;
}

/**
 * A length typed in the Unit System `from`, as it would be typed in `to`: in the default unit of
 * `to`, at the Imperial precision, so it still means the same length. Text that is not a readable
 * length in `from`, or a length whose Unit System does not change, is left as typed.
 */
export function convertTypedLength(text: string, change: UnitSystemChange): string {
  if (change.from === change.to) {
    return text;
  }
  const length = readLength(text, change.from);
  return length.ok ? editableLength(length.millimetres, change.to, change.options) : text;
}

/** The texts of an entry that are lengths: its Length and, in a Sheet Job, its Width. */
interface EntryLengths {
  readonly length: string;
  readonly width?: string;
}

/**
 * Stock or Cut List entries with their Length and Width converted (see `convertTypedLength`);
 * everything else they hold is left as it is.
 */
export function convertEntryLengths<T extends EntryLengths>(
  entries: readonly T[],
  change: UnitSystemChange,
): readonly T[] {
  return entries.map((entry) => ({
    ...entry,
    length: convertTypedLength(entry.length, change),
    ...(entry.width === undefined ? {} : { width: convertTypedLength(entry.width, change) }),
  }));
}

/** The job settings changed in a Job, each converted (see `convertTypedLength`). */
export function convertJobSettingsEdits(
  edits: Partial<SheetJobSettingsTexts>,
  change: UnitSystemChange,
): Partial<SheetJobSettingsTexts> {
  return Object.fromEntries(
    Object.entries(edits).map(([setting, text]) => [setting, convertTypedLength(text, change)]),
  );
}
