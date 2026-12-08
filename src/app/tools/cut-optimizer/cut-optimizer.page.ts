import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  PendingTasks,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { CuttingType } from '../../core/settings/cut-optimizer-defaults.calc';
import { SettingsStore } from '../../core/settings/settings-store';
import { Button } from '../../shared/ui/button/button';
import type { ConfirmOptions } from '../../shared/ui/confirm-dialog/confirm';
import { ConfirmService } from '../../shared/ui/confirm-dialog/confirm';
import { SegmentedControl } from '../../shared/ui/segmented-control/segmented-control';
import { CutListSection } from './components/cut-list-section/cut-list-section';
import { CuttingPlanView } from './components/cutting-plan/cutting-plan';
import { JobSettingsSection } from './components/job-settings-section/job-settings-section';
import { SheetCutListSection } from './components/sheet-cut-list-section/sheet-cut-list-section';
import { SheetStockSection } from './components/sheet-stock-section/sheet-stock-section';
import { StockSection } from './components/stock-section/stock-section';
import type { InputSnapshot } from './cut-optimizer.store';
import { CutOptimizerStore } from './cut-optimizer.store';
import { SheetCuttingPlanView } from './components/sheet-cutting-plan/sheet-cutting-plan';
import type { CuttingPlanRequest, SheetCuttingPlanRequest } from './cutting-plan-request.calc';
import { readCuttingPlanRequest, readSheetCuttingPlanRequest } from './cutting-plan-request.calc';
import { CUTTING_PLANNER, SHEET_CUTTING_PLANNER } from './cutting-planner';
import { editableLength } from './editable-length';
import type { SheetJobSettingsTexts } from './job-settings.calc';

/** The Cut Optimizer's page. */
@Component({
  selector: 'wt-cut-optimizer-page',
  imports: [
    TranslocoPipe,
    Button,
    SegmentedControl,
    StockSection,
    CutListSection,
    SheetStockSection,
    SheetCutListSection,
    JobSettingsSection,
    CuttingPlanView,
    SheetCuttingPlanView,
  ],
  templateUrl: './cut-optimizer.page.html',
  styleUrl: './cut-optimizer.page.css',
})
export default class CutOptimizerPage {
  protected readonly settings = inject(SettingsStore);
  /** The job, saved in the browser so it is still here when the woodworker comes back. */
  protected readonly job = inject(CutOptimizerStore);
  private readonly injector = inject(Injector);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly planner = inject(CUTTING_PLANNER);
  private readonly sheetPlanner = inject(SHEET_CUTTING_PLANNER);
  private readonly confirm = inject(ConfirmService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly cuttingPlan = viewChild(CuttingPlanView);
  private readonly sheetCuttingPlan = viewChild(SheetCuttingPlanView);

  private readonly cuttingTypeControl = viewChild.required<SegmentedControl<CuttingType>>(
    SegmentedControl<CuttingType>,
  );

  /**
   * The defaults of the job's Cutting Type as text, in the preferred Unit System. A job setting
   * shows its default until it is changed on this page. A Linear job has no minimum Offcut Width,
   * so it never shows that one.
   */
  protected readonly jobSettingsDefaults = computed<SheetJobSettingsTexts>(() => {
    const defaults = this.settings.sheetCutOptimizerDefaults();
    const { kerfMillimetres, trimMillimetres, minimumOffcutLengthMillimetres } =
      this.job.cuttingType() === 'sheet' ? defaults : this.settings.cutOptimizerDefaults();
    const unitSystem = this.settings.unitSystem();
    const options = this.lengthOptions();
    return {
      kerf: editableLength(kerfMillimetres, unitSystem, options),
      trim: editableLength(trimMillimetres, unitSystem, options),
      minimumOffcutLength: editableLength(minimumOffcutLengthMillimetres, unitSystem, options),
      minimumOffcutWidth: editableLength(
        defaults.minimumOffcutWidthMillimetres,
        unitSystem,
        options,
      ),
    };
  });

  /** How lengths are shown: the global precision, in the page's language. */
  protected readonly lengthOptions = computed(() => ({
    precision: this.settings.imperialPrecision(),
    language: this.settings.language(),
  }));

  /**
   * The input of the job's engine read from what is typed, or why the Cutting Plan cannot be
   * generated.
   */
  protected readonly request = computed(
    ():
      | { cuttingType: 'linear'; request: CuttingPlanRequest }
      | {
          cuttingType: 'sheet';
          request: SheetCuttingPlanRequest;
        } => {
      const jobSettings = { ...this.jobSettingsDefaults(), ...this.job.jobSettingsEdits() };
      const unitSystem = this.settings.unitSystem();
      return this.job.cuttingType() === 'sheet'
        ? {
            cuttingType: 'sheet',
            request: readSheetCuttingPlanRequest(
              {
                stock: this.job.sheetStock(),
                cutList: this.job.sheetCutList(),
                jobSettings,
                strategy: this.job.sheetStrategy(),
              },
              unitSystem,
            ),
          }
        : {
            cuttingType: 'linear',
            request: readCuttingPlanRequest(
              {
                stock: this.job.stock(),
                cutList: this.job.cutList(),
                jobSettings,
                strategy: this.job.strategy(),
              },
              unitSystem,
            ),
          };
    },
  );

  /**
   * Where generating stands: `building` while a Cutting Plan is built (it cannot be generated
   * again meanwhile), `failed` when the last one could not be built.
   */
  protected readonly generation = signal<'idle' | 'building' | 'failed'>('idle');

  /** The messages that explain the Generate action: why it is blocked, or that it failed. */
  protected readonly generateDescription = computed(() => {
    const ids = [
      ...(this.request().request.ok ? [] : ['generate-blocked']),
      ...(this.generation() === 'failed' ? ['generate-failed'] : []),
    ];
    return ids.length > 0 ? ids.join(' ') : null;
  });

  /** The Job as New Job left it, while the live region beside New Job says so. */
  private readonly newJobAnnouncedFor = signal<InputSnapshot | undefined>(undefined);

  /**
   * Whether the live region beside New Job says a new Job started: until the Job changes, so the
   * page never says so about a Job the woodworker has since filled in.
   */
  protected readonly newJobStarted = computed(
    () => this.newJobAnnouncedFor() === this.job.inputSnapshot(),
  );

  constructor() {
    // A Job restored with an up-to-date Cutting Plan generates it again, as Generate does, but
    // without moving focus: the woodworker did not ask for it.
    if (untracked(this.job.cuttingPlanToRestore)) {
      void this.generate({ focus: false });
    }
  }

  /**
   * Starts a new job on `cuttingType` (ADR 0007). A job with any Stock or Cut List entry typed
   * asks `question` first, and the selector stays on the job's Cutting Type unless the woodworker
   * confirms. The template translates the question, so its keys are checked with the others.
   */
  protected async chooseCuttingType(
    cuttingType: CuttingType,
    question: Pick<ConfirmOptions, 'heading' | 'message' | 'confirmLabel'>,
  ): Promise<void> {
    const current = this.job.cuttingType();
    if (cuttingType === current) {
      return;
    }
    if (!this.job.hasEntries()) {
      this.job.startJob(cuttingType);
      return;
    }
    // The radio button already moved: put it back until the woodworker confirms.
    this.cuttingTypeControl().value.set(current);
    if (await this.confirm.confirm({ ...question, variant: 'danger' })) {
      this.job.startJob(cuttingType);
    } else {
      // Focus came back to the radio button left unchecked: move it to the Cutting Type kept.
      this.host.nativeElement
        .querySelector<HTMLInputElement>('input[name="cutting-type"]:checked')
        ?.focus();
    }
  }

  /**
   * New Job: starts over on the Job's Cutting Type. A Job with any Stock or Cut List entry typed
   * asks `question` first, as changing the Cutting Type does. Focus stays on, or comes back to,
   * New Job (the confirmation gives it back), and the live region says the new Job started. The
   * template translates the question, so its keys are checked with the others.
   */
  protected async startNewJob(
    question: Pick<ConfirmOptions, 'heading' | 'message' | 'confirmLabel'>,
  ): Promise<void> {
    if (
      this.job.hasEntries() &&
      !(await this.confirm.confirm({ ...question, variant: 'danger' }))
    ) {
      return;
    }
    this.job.startNewJob();
    // The new Job empties the region first; it is filled after that render, so a second New Job
    // in a row changes its text and is announced again.
    const started = this.job.inputSnapshot();
    afterNextRender(
      () => {
        this.newJobAnnouncedFor.set(started);
      },
      { injector: this.injector },
    );
  }

  /**
   * Builds the Cutting Plan from the current input and moves focus to its summary. The plan is
   * a pending task, so the page is not stable until it arrives. When it cannot be built, the
   * previous plan is dropped, since it no longer matches what was asked for. The input is noted
   * before building, so a change made meanwhile marks the new plan out of date.
   */
  protected async generate(options: { focus: boolean } = { focus: true }): Promise<void> {
    const job = this.request();
    if (!job.request.ok || this.generation() === 'building') {
      return;
    }
    const inputSnapshot = this.job.inputSnapshot();
    this.generation.set('building');
    const done = this.pendingTasks.add();
    try {
      if (job.cuttingType === 'sheet') {
        const { input } = job.request;
        this.job.keepSheetCuttingPlan(await this.sheetPlanner(input), input, inputSnapshot);
      } else {
        const { input } = job.request;
        this.job.keepCuttingPlan(await this.planner(input), input, inputSnapshot);
      }
      this.generation.set('idle');
      if (options.focus) {
        afterNextRender(
          () => {
            (this.cuttingPlan() ?? this.sheetCuttingPlan())?.focusSummary();
          },
          { injector: this.injector },
        );
      }
    } catch {
      this.job.dropCuttingPlan();
      this.generation.set('failed');
    } finally {
      done();
    }
  }
}
