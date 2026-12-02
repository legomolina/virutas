import type { UnitSystem } from '../../shared/measurement/unit-system';
import type { CutListEntryTexts } from './cut-list-entry.calc';
import { readCutListEntry } from './cut-list-entry.calc';
import type { CutOptimizerInput, StrategyId } from './cut-optimizer.calc';
import type { JobSettingsTexts, SheetJobSettingsTexts } from './job-settings.calc';
import { readJobSettings, readSheetJobSettings } from './job-settings.calc';
import type { SheetCutListEntryTexts } from './sheet-cut-list-entry.calc';
import { readSheetCutListEntry } from './sheet-cut-list-entry.calc';
import type { SheetCutOptimizerInput, SheetStrategyId } from './sheet-cutting.calc';
import type { SheetStockEntryTexts } from './sheet-stock-entry.calc';
import { readSheetStockEntry } from './sheet-stock-entry.calc';
import type { StockEntryTexts } from './stock-entry.calc';
import { readStockEntry } from './stock-entry.calc';
import { isBlank } from './typed-entry.calc';

/** Everything the woodworker typed or chose to generate a Cutting Plan. */
export interface CuttingPlanRequestTexts {
  readonly stock: readonly StockEntryTexts[];
  readonly cutList: readonly CutListEntryTexts[];
  readonly jobSettings: JobSettingsTexts;
  readonly strategy: StrategyId;
}

/** Everything the woodworker typed or chose to generate a Sheet Cutting Plan. */
export interface SheetCuttingPlanRequestTexts {
  readonly stock: readonly SheetStockEntryTexts[];
  readonly cutList: readonly SheetCutListEntryTexts[];
  readonly jobSettings: SheetJobSettingsTexts;
  readonly strategy: SheetStrategyId;
}

/**
 * Why a Cutting Plan cannot be generated yet, most pressing first: `invalid-fields`, a value that
 * cannot be used; `incomplete-entries`, an entry filled in only in part; `missing-entries`, no
 * Stock or no Part to plan with.
 */
export type CuttingPlanBlocker = 'invalid-fields' | 'incomplete-entries' | 'missing-entries';

type Request<Input> =
  | { readonly ok: true; readonly input: Input }
  | { readonly ok: false; readonly reason: CuttingPlanBlocker };

export type CuttingPlanRequest = Request<CutOptimizerInput>;

export type SheetCuttingPlanRequest = Request<SheetCutOptimizerInput>;

interface Reading<T> {
  readonly errors: object;
  readonly entry?: T;
}

/** Whether any entry has a value that cannot be used. */
function hasErrors(readings: readonly Reading<unknown>[]): boolean {
  return readings.some((reading) => Object.keys(reading.errors).length > 0);
}

/** How one Cutting Type reads what was typed. */
interface Readers<StockTexts, PartTexts, SettingsTexts, Stock, Part, Settings> {
  readonly stock: (texts: StockTexts, unitSystem: UnitSystem) => Reading<Stock>;
  readonly part: (texts: PartTexts, unitSystem: UnitSystem) => Reading<Part>;
  readonly settings: (texts: SettingsTexts, unitSystem: UnitSystem) => { settings?: Settings };
}

/**
 * Reads what the woodworker typed into an engine's input, or says why it cannot be generated
 * yet. Entries left completely blank are left out, so an unused row does not block generating.
 */
function readRequest<
  StockTexts extends object,
  PartTexts extends object,
  SettingsTexts,
  Stock,
  Part,
  Settings,
  Strategy extends StrategyId | SheetStrategyId,
>(
  texts: {
    readonly stock: readonly StockTexts[];
    readonly cutList: readonly PartTexts[];
    readonly jobSettings: SettingsTexts;
    readonly strategy: Strategy;
  },
  unitSystem: UnitSystem,
  read: Readers<StockTexts, PartTexts, SettingsTexts, Stock, Part, Settings>,
): Request<{
  stock: Stock[];
  cutList: Part[];
  settings: Settings & { strategy: Strategy };
}> {
  const stock = texts.stock
    .filter((entry) => !isBlank(entry))
    .map((entry) => read.stock(entry, unitSystem));
  const cutList = texts.cutList
    .filter((entry) => !isBlank(entry))
    .map((entry) => read.part(entry, unitSystem));
  // Job settings come back only when every one of them can be used.
  const { settings } = read.settings(texts.jobSettings, unitSystem);

  if (hasErrors([...stock, ...cutList]) || settings === undefined) {
    return { ok: false, reason: 'invalid-fields' };
  }
  const stockEntries = stock.flatMap((reading) => (reading.entry ? [reading.entry] : []));
  const parts = cutList.flatMap((reading) => (reading.entry ? [reading.entry] : []));
  if (stockEntries.length < stock.length || parts.length < cutList.length) {
    return { ok: false, reason: 'incomplete-entries' };
  }
  if (stockEntries.length === 0 || parts.length === 0) {
    return { ok: false, reason: 'missing-entries' };
  }
  return {
    ok: true,
    input: {
      stock: stockEntries,
      cutList: parts,
      settings: { ...settings, strategy: texts.strategy },
    },
  };
}

/** Reads what was typed in a Linear job into the Linear engine's input (see `readRequest`). */
export function readCuttingPlanRequest(
  texts: CuttingPlanRequestTexts,
  unitSystem: UnitSystem,
): CuttingPlanRequest {
  return readRequest(texts, unitSystem, {
    stock: readStockEntry,
    part: readCutListEntry,
    settings: readJobSettings,
  });
}

/** Reads what was typed in a Sheet job into the Sheet engine's input (see `readRequest`). */
export function readSheetCuttingPlanRequest(
  texts: SheetCuttingPlanRequestTexts,
  unitSystem: UnitSystem,
): SheetCuttingPlanRequest {
  return readRequest(texts, unitSystem, {
    stock: readSheetStockEntry,
    part: readSheetCutListEntry,
    settings: readSheetJobSettings,
  });
}
