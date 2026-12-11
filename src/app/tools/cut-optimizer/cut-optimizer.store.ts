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
import { emptyCutListEntry, readCutListEntry } from './cut-list-entry.calc';
import { readCutListCsv, readSheetCutListCsv } from './cut-list-csv.calc';
import type { CutOptimizerInput, CuttingPlan, StrategyId } from './cut-optimizer.calc';
import type { JobSettingsEdits } from './job-settings.calc';
import type { TypedSheetCutListEntry } from './sheet-cut-list-entry.calc';
import { emptySheetCutListEntry, readSheetCutListEntry } from './sheet-cut-list-entry.calc';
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

/**
 * What importing a Cut List did: nothing, when the text was unreadable, or replaced the Cut List
 * with `entries` entries, `withErrors` when any of them shows an error.
 */
export type CutListImport =
  | { readonly state: 'unreadable' }
  | { readonly state: 'imported'; readonly entries: number; readonly withErrors: boolean };

/** Whether a reading of an entry found any value that cannot be used. */
function hasErrors(reading: { readonly errors: object }): boolean {
  return Object.keys(reading.errors).length > 0;
}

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
 * Cutting Type are also remembered, as Settings, for the next job. A Job Link's Job opens through
 * `openJob`, as a restored Job does, without changing any Setting (ADR 0011).
 */
@Service()
export class CutOptimizerStore {
  private readonly settings = inject(SettingsStore);
  private readonly storage = inject(JobStorage);

  /** Chosen once, when the job starts: a Cutting Type chosen later in another tab is not followed. */
  private readonly cuttingTypeState = signal<CuttingType>(this.settings.cuttingType());
  private readonly stockState = this.typedLengthsState<readonly TypedStockEntry[]>(
    [emptyStockEntry([])],
    convertEntryLengths,
  );
  private readonly cutListState = this.typedLengthsState<readonly TypedCutListEntry[]>(
    [emptyCutListEntry([])],
    convertEntryLengths,
  );
  private readonly sheetStockState = this.typedLengthsState<readonly TypedSheetStockEntry[]>(
    [emptySheetStockEntry([])],
    convertEntryLengths,
  );
  private readonly sheetCutListState = this.typedLengthsState<readonly TypedSheetCutListEntry[]>(
    [emptySheetCutListEntry([])],
    convertEntryLengths,
  );
  private readonly jobSettingsEditsState = this.typedLengthsState<JobSettingsEdits>(
    {},
    convertJobSettingsEdits,
  );
  private readonly strategyState = signal<StrategyId>(this.settings.linearStrategy());
  private readonly sheetStrategyState = signal<SheetStrategyId>(this.settings.sheetStrategy());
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

  /** The Job as it is saved, and as its Job Link writes it. */
  readonly jobToSave = computed<JobToSave>(() => {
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

  /** How many entries of the Cut List of the Job's Cutting Type are not blank. */
  readonly cutListEntryCount = computed(() => {
    const entries: readonly object[] =
      this.cuttingTypeState() === 'sheet' ? this.sheetCutListState() : this.cutListState();
    return entries.filter((entry) => !isBlank(entry)).length;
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
    // The Job an earlier visit saved wins over the "Cutting Type used last" (ADR 0010).
    const restored = this.loadSaved();
    if (restored !== undefined) {
      this.openJob(restored);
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
   * Opens `job`, read from a saved Job or a Job Link, in place of the Job in progress: its Cutting
   * Type, its entries and job settings as typed, converted to the current Unit System, and its
   * Strategy, or the one chosen last when it has none. The other Cutting Type's side starts empty.
   * When it had an up-to-date Cutting Plan, `cuttingPlanToRestore` says to generate it again.
   * Unlike `startJob`, it changes no Setting: whoever opens a Job Link keeps their own (ADR 0011).
   */
  openJob(job: SavedJob): void {
    // Without a Unit System it can read, the lengths are read in the current one.
    const change =
      job.unitSystem === undefined
        ? undefined
        : this.unitSystemChange(job.unitSystem, untracked(this.settings.unitSystem));
    const converted = <T>(value: T, convert: (value: T, change: UnitSystemChange) => T): T =>
      change === undefined ? value : convert(value, change);
    const sheet = job.cuttingType === 'sheet';

    this.cuttingTypeState.set(job.cuttingType);
    this.stockState.set(
      sheet ? [emptyStockEntry([])] : converted(identified(job.stock), convertEntryLengths),
    );
    this.cutListState.set(
      sheet ? [emptyCutListEntry([])] : converted(identified(job.cutList), convertEntryLengths),
    );
    this.sheetStockState.set(
      sheet ? converted(identified(job.stock), convertEntryLengths) : [emptySheetStockEntry([])],
    );
    this.sheetCutListState.set(
      sheet
        ? converted(identified(job.cutList), convertEntryLengths)
        : [emptySheetCutListEntry([])],
    );
    this.jobSettingsEditsState.set(converted(job.jobSettings, convertJobSettingsEdits));
    this.strategyState.set(
      (sheet ? undefined : job.strategy) ?? untracked(this.settings.linearStrategy),
    );
    this.sheetStrategyState.set(
      (sheet ? job.strategy : undefined) ?? untracked(this.settings.sheetStrategy),
    );
    this.generatedState.set(undefined);
    this.restoredPlanInputState.set(
      job.cuttingPlanUpToDate ? untracked(this.inputSnapshot) : undefined,
    );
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

  /**
   * Import: replaces the Cut List of the Job's Cutting Type with the one read from `text`, CSV or
   * cells pasted from a spreadsheet, its lengths kept as typed and read in the current Unit
   * System. Nothing else changes: not the Cutting Type, the Stock, the job settings or any
   * Setting. Unreadable text leaves the Cut List as it was.
   */
  importCutList(text: string): CutListImport {
    const unitSystem = this.settings.unitSystem();
    if (this.cuttingTypeState() === 'sheet') {
      const entries = readSheetCutListCsv(text);
      if (entries === undefined) {
        return { state: 'unreadable' };
      }
      this.sheetCutListState.set(identified(entries));
      return {
        state: 'imported',
        entries: entries.length,
        withErrors: entries.some((entry) => hasErrors(readSheetCutListEntry(entry, unitSystem))),
      };
    }
    const entries = readCutListCsv(text);
    if (entries === undefined) {
      return { state: 'unreadable' };
    }
    this.cutListState.set(identified(entries));
    return {
      state: 'imported',
      entries: entries.length,
      withErrors: entries.some((entry) => hasErrors(readCutListEntry(entry, unitSystem))),
    };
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
   * Job state holding typed lengths, which starts as `initial`, typed in the current Unit System.
   * Whenever the Unit System changes, they are converted to it, so the Job still means the same
   * lengths: typed text is read in the current Unit System, and a bare `2440` would otherwise turn
   * from millimetres into inches.
   */
  private typedLengthsState<T>(
    initial: T,
    convert: (value: T, change: UnitSystemChange) => T,
  ): WritableSignal<T> {
    return linkedSignal<UnitSystem, T>({
      source: this.settings.unitSystem,
      computation: (unitSystem, previous) =>
        previous === undefined
          ? initial
          : convert(previous.value, this.unitSystemChange(previous.source, unitSystem)),
    });
  }

  /**
   * The change from the Unit System lengths were typed in, `from`, to `to`. Only a change of Unit
   * System converts: the precision and language are those in force when it happens, and changing
   * them alone leaves the Job as typed.
   */
  private unitSystemChange(from: UnitSystem, to: UnitSystem): UnitSystemChange {
    return {
      from,
      to,
      options: untracked(() => ({
        precision: this.settings.imperialPrecision(),
        language: this.settings.language(),
      })),
    };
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
