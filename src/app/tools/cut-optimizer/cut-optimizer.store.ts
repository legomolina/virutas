import type { WritableSignal } from '@angular/core';
import { computed, effect, inject, linkedSignal, Service, signal, untracked } from '@angular/core';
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
import type { JobSettingsEdits } from './job-settings.calc';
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
import type { Identified } from './typed-entry.calc';
import { isBlank } from './typed-entry.calc';
import type { JobToSave, SavedJob } from './job-document.calc';
import { jobDocument, savedJob } from './job-document.calc';
import type { UnitSystemChange } from './job-lengths.calc';
import { convertEntryLengths, convertJobSettingsEdits } from './job-lengths.calc';
import { JobStorage } from './job-storage';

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

/** Entries read from a saved Job, with the ids the page tells them apart by. */
function identified<T extends object>(entries: readonly T[]): readonly (T & Identified)[] {
  return entries.map((entry, index) => ({ ...entry, id: index + 1 }));
}

/**
 * The Cut Optimizer job: its Cutting Type, the Stock, Cut List and job settings as typed, and the
 * last Cutting Plan. When the Unit System changes, the lengths typed are converted to it, so they
 * keep meaning the same lengths (to the Imperial precision).
 *
 * The Job is saved in the browser through `JobStorage` on every change, and restored when the Cut
 * Optimizer opens (ADR 0010): everything typed, the Strategy and whether the Cutting Plan was up
 * to date, not the plan itself. When storage fails, the Job stays in memory for the browser
 * session. A Job saved in another tab is not followed. The Cutting Type and the Strategy of each
 * Cutting Type are also remembered, as Settings, for the next job.
 */
@Service()
export class CutOptimizerStore {
  private readonly settings = inject(SettingsStore);
  private readonly storage = inject(JobStorage);

  /** The Job an earlier visit saved, read once when the Cut Optimizer opens. */
  private readonly restored = this.loadSaved();

  /** Chosen once, when the job starts: a Cutting Type chosen later in another tab is not followed. */
  private readonly cuttingTypeState = signal<CuttingType>(
    this.restored?.cuttingType ?? this.settings.cuttingType(),
  );
  private readonly stockState = this.typedLengthsState<readonly TypedStockEntry[]>(
    () =>
      this.restored?.cuttingType === 'linear'
        ? identified(this.restored.stock)
        : [emptyStockEntry([])],
    convertEntryLengths,
  );
  private readonly cutListState = this.typedLengthsState<readonly TypedCutListEntry[]>(
    () =>
      this.restored?.cuttingType === 'linear'
        ? identified(this.restored.cutList)
        : [emptyCutListEntry([])],
    convertEntryLengths,
  );
  private readonly sheetStockState = this.typedLengthsState<readonly TypedSheetStockEntry[]>(
    () =>
      this.restored?.cuttingType === 'sheet'
        ? identified(this.restored.stock)
        : [emptySheetStockEntry([])],
    convertEntryLengths,
  );
  private readonly sheetCutListState = this.typedLengthsState<readonly TypedSheetCutListEntry[]>(
    () =>
      this.restored?.cuttingType === 'sheet'
        ? identified(this.restored.cutList)
        : [emptySheetCutListEntry([])],
    convertEntryLengths,
  );
  private readonly jobSettingsEditsState = this.typedLengthsState<JobSettingsEdits>(
    () => this.restored?.jobSettings ?? {},
    convertJobSettingsEdits,
  );
  private readonly strategyState = signal<StrategyId>(
    (this.restored?.cuttingType === 'linear' ? this.restored.strategy : undefined) ??
      this.settings.linearStrategy(),
  );
  private readonly sheetStrategyState = signal<SheetStrategyId>(
    (this.restored?.cuttingType === 'sheet' ? this.restored.strategy : undefined) ??
      this.settings.sheetStrategy(),
  );
  private readonly generatedState = signal<GeneratedPlan | undefined>(undefined);

  /**
   * The input of a restored Job that had an up-to-date Cutting Plan when it was saved, until the
   * plan is generated again, dropped or the Job changes.
   */
  private readonly restoredPlanInputState = signal<InputSnapshot | undefined>(undefined);

  /**
   * Whether the Job has an up-to-date Cutting Plan: one generated and not out of date, or, for a
   * restored Job that had one, nothing changed since it was restored.
   */
  private readonly cuttingPlanUpToDate = computed(() => {
    const generatedFrom = this.generatedState()?.inputSnapshot ?? this.restoredPlanInputState();
    return generatedFrom !== undefined && generatedFrom === this.inputSnapshot();
  });

  /** The Job as it is saved. */
  private readonly jobToSave = computed<JobToSave>(() => {
    const common = {
      unitSystem: this.settings.unitSystem(),
      jobSettings: this.jobSettingsEditsState(),
      cuttingPlanUpToDate: this.cuttingPlanUpToDate(),
    };
    return this.cuttingTypeState() === 'sheet'
      ? {
          ...common,
          cuttingType: 'sheet',
          stock: this.sheetStockState(),
          cutList: this.sheetCutListState(),
          strategy: this.sheetStrategyState(),
        }
      : {
          ...common,
          cuttingType: 'linear',
          stock: this.stockState(),
          cutList: this.cutListState(),
          strategy: this.strategyState(),
        };
  });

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

  /**
   * Whether the Job was restored with an up-to-date Cutting Plan that has not been generated again
   * yet, so the page must generate it (ADR 0010).
   */
  readonly cuttingPlanToRestore = computed(
    () =>
      this.generatedState() === undefined &&
      this.restoredPlanInputState() !== undefined &&
      this.restoredPlanInputState() === this.inputSnapshot(),
  );

  /** Whether any input changed since the Cutting Plan was generated. Undoing it does not count. */
  readonly outOfDate = computed(() => {
    const generated = this.generatedState();
    return generated !== undefined && generated.inputSnapshot !== this.inputSnapshot();
  });

  constructor() {
    if (this.restored?.cuttingPlanUpToDate === true) {
      this.restoredPlanInputState.set(untracked(this.inputSnapshot));
    }
    // Opening the Cut Optimizer changes nothing, so it saves nothing: a saved Job this version
    // cannot read, such as one from a later version, stays until the woodworker changes the Job.
    const opened = untracked(this.jobToSave);
    effect(() => {
      const job = this.jobToSave();
      if (job !== opened) {
        this.save(job);
      }
    });
  }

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
    this.dropCuttingPlan();
  }

  /**
   * New Job: starts over on the Job's Cutting Type, as `startJob` does, so the saved Job is
   * emptied too and the Strategy is the one chosen last.
   */
  startNewJob(): void {
    this.startJob(this.cuttingTypeState());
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
    this.restoredPlanInputState.set(undefined);
  }

  /**
   * Job state holding typed lengths, which starts as `initial()`, typed in the Unit System the
   * restored Job was saved in, if any. Whenever the Unit System differs from the one the lengths
   * are typed in, they are converted to it, so the Job still means the same lengths: typed text is
   * read in the current Unit System, and a bare `2440` would otherwise turn from millimetres into
   * inches.
   */
  private typedLengthsState<T>(
    initial: () => T,
    convert: (value: T, change: UnitSystemChange) => T,
  ): WritableSignal<T> {
    return linkedSignal<UnitSystem, T>({
      source: this.settings.unitSystem,
      computation: (unitSystem, previous) => {
        const value = previous === undefined ? initial() : previous.value;
        const from = previous === undefined ? this.restored?.unitSystem : previous.source;
        return from === undefined
          ? value
          : convert(value, {
              from,
              to: unitSystem,
              // Only a change of Unit System converts. The precision and language are those in force
              // when the Job is next read after it, and changing them alone leaves the Job as typed.
              options: untracked(() => ({
                precision: this.settings.imperialPrecision(),
                language: this.settings.language(),
              })),
            });
      },
    });
  }

  /** The Job an earlier visit saved, or none when there is none, it cannot be read or storage fails. */
  private loadSaved(): SavedJob | undefined {
    try {
      return savedJob(this.storage.load());
    } catch {
      return undefined;
    }
  }

  /** Saves the Job, best effort: when storage fails it stays in memory. */
  private save(job: JobToSave): void {
    try {
      this.storage.save(jobDocument(job));
    } catch {
      // Blocked, private mode or full: the Job stays in memory.
    }
  }
}
