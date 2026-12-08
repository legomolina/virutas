import type { ReadLengthError } from '../../shared/measurement/read-length.calc';
import { readLength } from '../../shared/measurement/read-length.calc';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import type { JobSettings } from './cut-optimizer.calc';

/** A job setting of a Linear Job, each a length of zero or more. */
export type JobSetting = 'kerf' | 'trim' | 'minimumOffcutLength';

/** A job setting of a Sheet Job: the Linear ones plus the Minimum Offcut Width. */
export type SheetJobSetting = JobSetting | 'minimumOffcutWidth';

/** The job settings of a Linear Job exactly as typed. */
export type JobSettingsTexts = Readonly<Record<JobSetting, string>>;

/** The job settings of a Sheet Job exactly as typed. */
export type SheetJobSettingsTexts = Readonly<Record<SheetJobSetting, string>>;

/** The job settings changed in a Job, as typed; a Linear Job has no Minimum Offcut Width. */
export type JobSettingsEdits = Partial<SheetJobSettingsTexts>;

/** What is wrong with each job setting that cannot be used. */
export type JobSettingsErrors = Readonly<Partial<Record<SheetJobSetting, ReadLengthError>>>;

export interface JobSettingsReading {
  readonly errors: JobSettingsErrors;
  /** Set only when every setting can be used. */
  readonly settings?: Omit<JobSettings, 'strategy'>;
}

export interface SheetJobSettingsReading {
  readonly errors: JobSettingsErrors;
  /** Set only when every setting can be used. */
  readonly settings?: Omit<JobSettings, 'strategy'> & {
    readonly minimumOffcutWidthMillimetres: number;
  };
}

/**
 * Reads the typed job settings of a Linear Job. Each must be a length of zero or more; an empty
 * one is an error too, since the job has no other value to fall back on. A value that cannot be
 * used is reported on its own setting, whatever the others hold.
 */
export function readJobSettings(
  texts: JobSettingsTexts,
  unitSystem: UnitSystem,
): JobSettingsReading {
  const kerf = readLength(texts.kerf, unitSystem);
  const trim = readLength(texts.trim, unitSystem);
  const minimumOffcutLength = readLength(texts.minimumOffcutLength, unitSystem);

  const errors: JobSettingsErrors = {
    ...(kerf.ok ? {} : { kerf: kerf.error }),
    ...(trim.ok ? {} : { trim: trim.error }),
    ...(minimumOffcutLength.ok ? {} : { minimumOffcutLength: minimumOffcutLength.error }),
  };

  if (!kerf.ok || !trim.ok || !minimumOffcutLength.ok) {
    return { errors };
  }
  return {
    errors,
    settings: {
      kerfMillimetres: kerf.millimetres,
      trimMillimetres: trim.millimetres,
      minimumOffcutLengthMillimetres: minimumOffcutLength.millimetres,
    },
  };
}

/**
 * Reads the typed job settings of a Sheet Job: those of a Linear Job, read the same way, plus the
 * Minimum Offcut Width, a length of zero or more too.
 */
export function readSheetJobSettings(
  texts: SheetJobSettingsTexts,
  unitSystem: UnitSystem,
): SheetJobSettingsReading {
  const linear = readJobSettings(texts, unitSystem);
  const minimumOffcutWidth = readLength(texts.minimumOffcutWidth, unitSystem);

  const errors: JobSettingsErrors = {
    ...linear.errors,
    ...(minimumOffcutWidth.ok ? {} : { minimumOffcutWidth: minimumOffcutWidth.error }),
  };

  if (linear.settings === undefined || !minimumOffcutWidth.ok) {
    return { errors };
  }
  return {
    errors,
    settings: {
      ...linear.settings,
      minimumOffcutWidthMillimetres: minimumOffcutWidth.millimetres,
    },
  };
}
