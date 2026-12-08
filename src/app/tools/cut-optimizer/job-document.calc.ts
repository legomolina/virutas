import type {
  CuttingType,
  LinearStrategy,
  SheetStrategy,
} from '../../core/settings/cut-optimizer-defaults.calc';
import { isLinearStrategy, isSheetStrategy } from '../../core/settings/cut-optimizer-defaults.calc';
import { isUnitSystem } from '../../core/settings/settings-document.calc';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import type { CutListEntryTexts } from './cut-list-entry.calc';
import type { JobSettingsEdits, SheetJobSetting } from './job-settings.calc';
import type { SheetCutListEntryTexts } from './sheet-cut-list-entry.calc';
import type { SheetStockEntryTexts } from './sheet-stock-entry.calc';
import type { StockEntryTexts } from './stock-entry.calc';

/** The version of the saved Job format this app reads and writes. */
const VERSION = 1;

/** What a Job of either Cutting Type keeps beside its entries and its Strategy. */
interface JobCommon {
  /** The Unit System the lengths were typed in, so they can be converted when it has changed. */
  readonly unitSystem: UnitSystem;
  /** The job settings changed in the Job, as typed; the others follow the defaults in Settings. */
  readonly jobSettings: JobSettingsEdits;
  /** Whether the Job had an up-to-date Cutting Plan when it was saved. */
  readonly cuttingPlanUpToDate: boolean;
}

interface LinearJob extends JobCommon {
  readonly cuttingType: 'linear';
  readonly stock: readonly StockEntryTexts[];
  readonly cutList: readonly CutListEntryTexts[];
  readonly strategy: LinearStrategy;
}

interface SheetJob extends JobCommon {
  readonly cuttingType: 'sheet';
  readonly stock: readonly SheetStockEntryTexts[];
  readonly cutList: readonly SheetCutListEntryTexts[];
  readonly strategy: SheetStrategy;
}

/**
 * The Cut Optimizer's Job to save in the browser (ADR 0010): what was typed, not how the page
 * holds it. Entries may hold more than their texts, such as an id, which is not saved.
 */
export type JobToSave = LinearJob | SheetJob;

/** The document a Job is saved as: versioned, so a later format can migrate it. */
export type JobDocument = JobToSave & { readonly version: typeof VERSION };

/**
 * The Job read from what was saved. The Unit System or the Strategy is left out when it was
 * invalid: the lengths are then read in the current Unit System, and the Strategy is the one a new
 * Job starts with.
 */
export type SavedJob =
  | (Omit<LinearJob, 'unitSystem' | 'strategy'> &
      Partial<Pick<LinearJob, 'unitSystem' | 'strategy'>>)
  | (Omit<SheetJob, 'unitSystem' | 'strategy'> &
      Partial<Pick<SheetJob, 'unitSystem' | 'strategy'>>);

/** The job settings of each Cutting Type. */
const JOB_SETTINGS = {
  linear: ['kerf', 'trim', 'minimumOffcutLength'],
  sheet: ['kerf', 'trim', 'minimumOffcutLength', 'minimumOffcutWidth'],
} as const satisfies Record<CuttingType, readonly SheetJobSetting[]>;

const EMPTY_STOCK: StockEntryTexts = { length: '', quantity: '' };
const EMPTY_PART: CutListEntryTexts = { name: '', length: '', quantity: '' };
const EMPTY_SHEET_STOCK: SheetStockEntryTexts = { length: '', width: '', quantity: '' };
const EMPTY_SHEET_PART: SheetCutListEntryTexts = {
  name: '',
  length: '',
  width: '',
  quantity: '',
  followsGrain: false,
};

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

/*
 * Each reader takes only what an entry has typed, and gives `undefined` when any of it is not
 * what that entry holds.
 */

function stockOf(entry: unknown): StockEntryTexts | undefined {
  const { length, quantity } = isRecord(entry) ? entry : {};
  return isText(length) && isText(quantity) ? { length, quantity } : undefined;
}

function partOf(entry: unknown): CutListEntryTexts | undefined {
  const { name, length, quantity } = isRecord(entry) ? entry : {};
  return isText(name) && isText(length) && isText(quantity)
    ? { name, length, quantity }
    : undefined;
}

function sheetStockOf(entry: unknown): SheetStockEntryTexts | undefined {
  const { length, width, quantity } = isRecord(entry) ? entry : {};
  return isText(length) && isText(width) && isText(quantity)
    ? { length, width, quantity }
    : undefined;
}

function sheetPartOf(entry: unknown): SheetCutListEntryTexts | undefined {
  const { name, length, width, quantity, followsGrain } = isRecord(entry) ? entry : {};
  return isText(name) &&
    isText(length) &&
    isText(width) &&
    isText(quantity) &&
    typeof followsGrain === 'boolean'
    ? { name, length, width, quantity, followsGrain }
    : undefined;
}

/** The entries of `list` that `read` can read, or one `empty` entry when none can. */
function entriesOf<T>(list: unknown, read: (entry: unknown) => T | undefined, empty: T): T[] {
  const entries = (Array.isArray(list) ? list : [])
    .map(read)
    .filter((entry) => entry !== undefined);
  return entries.length > 0 ? entries : [empty];
}

/** The job settings of `cuttingType` in `group` that are text. */
function jobSettingsOf(group: unknown, cuttingType: CuttingType): JobSettingsEdits {
  const settings = isRecord(group) ? group : {};
  const edits: Partial<Record<SheetJobSetting, string>> = {};
  for (const setting of JOB_SETTINGS[cuttingType]) {
    const text = settings[setting];
    if (isText(text)) {
      edits[setting] = text;
    }
  }
  return edits;
}

/** The document to save for `job`, with only the texts of each entry. */
export function jobDocument(job: JobToSave): JobDocument {
  const common = {
    version: VERSION,
    unitSystem: job.unitSystem,
    jobSettings: jobSettingsOf(job.jobSettings, job.cuttingType),
    cuttingPlanUpToDate: job.cuttingPlanUpToDate,
  } as const;
  if (job.cuttingType === 'sheet') {
    return {
      ...common,
      cuttingType: 'sheet',
      stock: job.stock.map(({ length, width, quantity }) => ({ length, width, quantity })),
      cutList: job.cutList.map(({ name, length, width, quantity, followsGrain }) => ({
        name,
        length,
        width,
        quantity,
        followsGrain,
      })),
      strategy: job.strategy,
    };
  }
  return {
    ...common,
    cuttingType: 'linear',
    stock: job.stock.map(({ length, quantity }) => ({ length, quantity })),
    cutList: job.cutList.map(({ name, length, quantity }) => ({ name, length, quantity })),
    strategy: job.strategy,
  };
}

/**
 * The Job in what was saved, each field checked. An invalid field is left out, and the others
 * kept; an invalid entry is dropped, and a list left empty gets one empty entry. Data in an
 * unknown version, that is not a document at all, or whose Cutting Type (which gives the entries
 * their meaning) is not known, gives no Job.
 */
export function savedJob(saved: unknown): SavedJob | undefined {
  if (!isRecord(saved) || saved['version'] !== VERSION) {
    return undefined;
  }
  const { cuttingType, unitSystem, strategy, stock, cutList, jobSettings } = saved;
  const common = {
    ...(isUnitSystem(unitSystem) ? { unitSystem } : {}),
    cuttingPlanUpToDate: saved['cuttingPlanUpToDate'] === true,
  };
  if (cuttingType === 'linear') {
    return {
      ...common,
      cuttingType,
      stock: entriesOf(stock, stockOf, EMPTY_STOCK),
      cutList: entriesOf(cutList, partOf, EMPTY_PART),
      jobSettings: jobSettingsOf(jobSettings, cuttingType),
      ...(isLinearStrategy(strategy) ? { strategy } : {}),
    };
  }
  if (cuttingType === 'sheet') {
    return {
      ...common,
      cuttingType,
      stock: entriesOf(stock, sheetStockOf, EMPTY_SHEET_STOCK),
      cutList: entriesOf(cutList, sheetPartOf, EMPTY_SHEET_PART),
      jobSettings: jobSettingsOf(jobSettings, cuttingType),
      ...(isSheetStrategy(strategy) ? { strategy } : {}),
    };
  }
  return undefined;
}
