import type { WritableSignal } from '@angular/core';
import { computed, inject, linkedSignal, Service, signal, untracked } from '@angular/core';
import type {
  CutOptimizerDefaults,
  CuttingType,
  SheetCutOptimizerDefaults,
} from '../../core/settings/cut-optimizer-defaults.calc';
import { SettingsStore } from '../../core/settings/settings-store';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import type { TypedCutListEntry } from './cut-list-entry.calc';
import { emptyCutListEntry } from './cut-list-entry.calc';
import type { CutOptimizerInput, CuttingPlan, StrategyId } from './cut-optimizer.calc';
import type { SheetJobSettingsTexts } from './job-settings.calc';
import type { TypedSheetCutListEntry } from './sheet-cut-list-entry.calc';
import { emptySheetCutListEntry } from './sheet-cut-list-entry.calc';
import type {
  SheetCutOptimizerInput,
  SheetCuttingPlan,
  SheetStrategyId,
} from './sheet-cutting.calc';
import type { TypedSheetStockEntry } from './sheet-stock-entry.calc';
import { emptySheetStockEntry } from './sheet-stock-entry.calc';
import type { TypedStockEntry } from './stock-entry.calc';
import { emptyStockEntry } from './stock-entry.calc';
import { isBlank } from './typed-entry.calc';
import type { UnitSystemChange } from './job-lengths.calc';
import { convertEntryLengths, convertJobSettingsEdits } from './job-lengths.calc';

/** The job settings changed in a job, as typed; a Linear job has no Minimum Offcut Width. */
export type JobSettingsEdits = Partial<SheetJobSettingsTexts>;

/**
 * Everything the engine's input is read from, at one moment. Compared by identity: any change
 * makes a new one, even a change back to an earlier value.
 */
export interface InputSnapshot {
  readonly stock: readonly TypedStockEntry[];
  readonly cutList: readonly TypedCutListEntry[];
  readonly sheetStock: readonly TypedSheetStockEntry[];
  readonly sheetCutList: readonly TypedSheetCutListEntry[];
  readonly jobSettingsEdits: JobSettingsEdits;
  readonly strategy: StrategyId;
  readonly sheetStrategy: SheetStrategyId;
  /** The defaults of the job's Cutting Type. */
  readonly defaults: CutOptimizerDefaults | SheetCutOptimizerDefaults;
  readonly unitSystem: UnitSystem;
}

/** A generated Cutting Plan of either Cutting Type, with the input it was generated from. */
export type GeneratedPlan = (
  | {
      readonly cuttingType: 'linear';
      readonly plan: CuttingPlan;
      readonly input: CutOptimizerInput;
    }
  | {
      readonly cuttingType: 'sheet';
      readonly plan: SheetCuttingPlan;
      readonly input: SheetCutOptimizerInput;
    }
) & {
  /** What was typed and set when the plan was generated. */
  readonly inputSnapshot: InputSnapshot;
};

/**
 * The Cut Optimizer job: its Cutting Type, the Stock, Cut List and job settings as typed, and the
 * last Cutting Plan. When the Unit System changes, the lengths typed are converted to it, so they
 * keep meaning the same lengths. It lives in memory for the browser session: it survives leaving the Tool and
 * coming back, not a reload, and nothing of it is written to browser storage. Only the Cutting
 * Type and the Strategy of each Cutting Type are remembered, as Settings, for the next job.
 */
@Service()
export class CutOptimizerStore {
  private readonly settings = inject(SettingsStore);

  /** Chosen once, when the job starts: a Cutting Type chosen later in another tab is not followed. */
  private readonly cuttingTypeState = signal<CuttingType>(this.settings.cuttingType());
  private readonly stockState = this.lengthsTyped<readonly TypedStockEntry[]>(
    () => [emptyStockEntry([])],
    convertEntryLengths,
  );
  private readonly cutListState = this.lengthsTyped<readonly TypedCutListEntry[]>(
    () => [emptyCutListEntry([])],
    convertEntryLengths,
  );
  private readonly sheetStockState = this.lengthsTyped<readonly TypedSheetStockEntry[]>(
    () => [emptySheetStockEntry([])],
    convertEntryLengths,
  );
  private readonly sheetCutListState = this.lengthsTyped<readonly TypedSheetCutListEntry[]>(
    () => [emptySheetCutListEntry([])],
    convertEntryLengths,
  );
  private readonly jobSettingsEditsState = this.lengthsTyped<JobSettingsEdits>(
    () => ({}),
    convertJobSettingsEdits,
  );
  private readonly strategyState = signal<StrategyId>(this.settings.linearStrategy());
  private readonly sheetStrategyState = signal<SheetStrategyId>(this.settings.sheetStrategy());
  private readonly generatedState = signal<GeneratedPlan | undefined>(undefined);

  /** Whether this job cuts boards and battens (Linear) or sheet goods (Sheet). */
  readonly cuttingType = this.cuttingTypeState.asReadonly();

  /** The Stock entries of a Linear job as typed; a new job starts with one empty entry. */
  readonly stock = this.stockState.asReadonly();

  /** The Cut List of a Linear job as typed; a new job starts with one empty Part. */
  readonly cutList = this.cutListState.asReadonly();

  /** The Stock entries of a Sheet job as typed; a new job starts with one empty entry. */
  readonly sheetStock = this.sheetStockState.asReadonly();

  /** The Cut List of a Sheet job as typed; a new job starts with one empty Part. */
  readonly sheetCutList = this.sheetCutListState.asReadonly();

  /** The job settings changed in this job, as typed; the others follow the defaults. */
  readonly jobSettingsEdits = this.jobSettingsEditsState.asReadonly();

  /** The Strategy a Linear job's Cutting Plan is built with; a new job starts on the one chosen last. */
  readonly strategy = this.strategyState.asReadonly();

  /** The Strategy a Sheet job's Cutting Plan is built with; a new job starts on the one chosen last. */
  readonly sheetStrategy = this.sheetStrategyState.asReadonly();

  /** The last Cutting Plan generated, with its input, if any. */
  readonly generated = this.generatedState.asReadonly();

  /**
   * Whether any Stock or Cut List entry of this job has something typed, so starting a new job
   * would lose it. The job settings do not count: they come back from the defaults.
   */
  readonly hasEntries = computed(() => {
    const entries: readonly object[] =
      this.cuttingTypeState() === 'sheet'
        ? [...this.sheetStockState(), ...this.sheetCutListState()]
        : [...this.stockState(), ...this.cutListState()];
    return entries.some((entry) => !isBlank(entry));
  });

  /**
   * Everything the engine's input is read from, as it is now. Changing the language or the
   * precision does not change it: they change how lengths are shown, not the input.
   */
  readonly inputSnapshot = computed<InputSnapshot>(() => ({
    stock: this.stockState(),
    cutList: this.cutListState(),
    sheetStock: this.sheetStockState(),
    sheetCutList: this.sheetCutListState(),
    jobSettingsEdits: this.jobSettingsEditsState(),
    strategy: this.strategyState(),
    sheetStrategy: this.sheetStrategyState(),
    defaults:
      this.cuttingTypeState() === 'sheet'
        ? this.settings.sheetCutOptimizerDefaults()
        : this.settings.cutOptimizerDefaults(),
    unitSystem: this.settings.unitSystem(),
  }));

  /** Whether any input changed since the Cutting Plan was generated. Undoing it does not count. */
  readonly outOfDate = computed(() => {
    const generated = this.generatedState();
    return generated !== undefined && generated.inputSnapshot !== this.inputSnapshot();
  });

  /**
   * Starts a new job on `cuttingType` (ADR 0007): every entry, job setting and the Cutting Plan
   * go, so the job settings follow that Cutting Type's defaults. The Cutting Type is saved as the
   * one the next visit starts on.
   */
  startJob(cuttingType: CuttingType): void {
    this.settings.setCuttingType(cuttingType);
    this.cuttingTypeState.set(cuttingType);
    this.stockState.set([emptyStockEntry([])]);
    this.cutListState.set([emptyCutListEntry([])]);
    this.sheetStockState.set([emptySheetStockEntry([])]);
    this.sheetCutListState.set([emptySheetCutListEntry([])]);
    this.jobSettingsEditsState.set({});
    this.strategyState.set(this.settings.linearStrategy());
    this.sheetStrategyState.set(this.settings.sheetStrategy());
    this.generatedState.set(undefined);
  }

  setStock(entries: readonly TypedStockEntry[]): void {
    this.stockState.set(entries);
  }

  setCutList(entries: readonly TypedCutListEntry[]): void {
    this.cutListState.set(entries);
  }

  setSheetStock(entries: readonly TypedSheetStockEntry[]): void {
    this.sheetStockState.set(entries);
  }

  setSheetCutList(entries: readonly TypedSheetCutListEntry[]): void {
    this.sheetCutListState.set(entries);
  }

  setJobSettingsEdits(edits: JobSettingsEdits): void {
    this.jobSettingsEditsState.set(edits);
  }

  /** Sets the Strategy of a Linear job, and saves it as the one the next Linear job starts with. */
  setStrategy(strategy: StrategyId): void {
    this.settings.setLinearStrategy(strategy);
    this.strategyState.set(strategy);
  }

  /** Sets the Strategy of a Sheet job, and saves it as the one the next Sheet job starts with. */
  setSheetStrategy(strategy: SheetStrategyId): void {
    this.settings.setSheetStrategy(strategy);
    this.sheetStrategyState.set(strategy);
  }

  /**
   * Keeps `plan` as the last Cutting Plan, with the engine's `input` it was built from and the
   * `inputSnapshot` taken when building started, so a change made meanwhile marks it out of date.
   */
  keepCuttingPlan(plan: CuttingPlan, input: CutOptimizerInput, inputSnapshot: InputSnapshot): void {
    this.generatedState.set({ cuttingType: 'linear', plan, input, inputSnapshot });
  }

  /** Keeps a Sheet Cutting Plan as the last Cutting Plan, as `keepCuttingPlan` does a Linear one. */
  keepSheetCuttingPlan(
    plan: SheetCuttingPlan,
    input: SheetCutOptimizerInput,
    inputSnapshot: InputSnapshot,
  ): void {
    this.generatedState.set({ cuttingType: 'sheet', plan, input, inputSnapshot });
  }

  /** Drops the last Cutting Plan, when it no longer matches what was asked for. */
  dropCuttingPlan(): void {
    this.generatedState.set(undefined);
  }

  /**
   * Job state holding typed lengths, which starts as `initial()`. When the Unit System changes,
   * its lengths are converted to the new one, so the Job still means the same lengths: typed text
   * is read in the current Unit System, and a bare `2440` would otherwise turn from millimetres
   * into inches.
   */
  private lengthsTyped<T>(
    initial: () => T,
    convert: (value: T, change: UnitSystemChange) => T,
  ): WritableSignal<T> {
    return linkedSignal<UnitSystem, T>({
      source: this.settings.unitSystem,
      computation: (unitSystem, previous) =>
        previous === undefined
          ? initial()
          : convert(previous.value, {
              from: previous.source,
              to: unitSystem,
              // Only a change of Unit System converts: the precision and language it is written
              // with are read when it happens, so changing them alone leaves the Job as typed.
              options: untracked(() => ({
                precision: this.settings.imperialPrecision(),
                language: this.settings.language(),
              })),
            }),
    });
  }
}
