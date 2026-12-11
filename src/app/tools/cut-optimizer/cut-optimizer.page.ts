import { Location } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  PendingTasks,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import type { CuttingType } from '../../core/settings/cut-optimizer-defaults.calc';
import { SettingsStore } from '../../core/settings/settings-store';
import type { NewToast } from '../../core/toast/toast-store';
import { ToastStore } from '../../core/toast/toast-store';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';
import type { ConfirmOptions } from '../../shared/ui/confirm-dialog/confirm';
import { ConfirmService } from '../../shared/ui/confirm-dialog/confirm';
import { SegmentedControl } from '../../shared/ui/segmented-control/segmented-control';
import { CutListSection } from './components/cut-list-section/cut-list-section';
import { CuttingPlanView } from './components/cutting-plan/cutting-plan';
import { ImportCutListDialog } from './components/import-cut-list-dialog/import-cut-list-dialog';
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
import { writeCutListCsv } from './cut-list-csv.calc';
import { editableLength } from './editable-length';
import type { JobToSave, SavedJob } from './job-document.calc';
import { writeJobLink } from './job-link.calc';
import { JOB_LINK_PARAMETER, jobLinkIn } from './job-link.resolver';
import type { SheetJobSettingsTexts } from './job-settings.calc';

/** What the live region beside New Job can say. */
type Announcement = 'newJobStarted' | 'sharedJobOpened';

/** What a Job Link is written from: the Job in progress and the job settings it does not change. */
interface JobLinkSource {
  readonly job: JobToSave;
  readonly jobSettingsDefaults: SheetJobSettingsTexts;
}

/** The key of the Share toast: pressing Share again replaces it instead of stacking another. */
const SHARE_TOAST_KEY = 'cut-optimizer-share';

/** The key of the Import toast: importing again replaces it instead of stacking another. */
const IMPORT_TOAST_KEY = 'cut-optimizer-import';

/** The Share toast once the Job Link is copied, or when it could not be. */
const SHARE_TOASTS: Readonly<Record<'copied' | 'copyFailed', NewToast>> = {
  copied: {
    key: SHARE_TOAST_KEY,
    variant: 'success',
    title: { key: 'jobLink.copied.title' },
    description: { key: 'jobLink.copied.description' },
  },
  copyFailed: {
    key: SHARE_TOAST_KEY,
    variant: 'error',
    title: { key: 'jobLink.copyFailed.title' },
    description: { key: 'jobLink.copyFailed.description' },
  },
};

/** The Cut Optimizer's page. */
@Component({
  selector: 'wt-cut-optimizer-page',
  imports: [
    TranslocoPipe,
    Button,
    Icon,
    SegmentedControl,
    StockSection,
    CutListSection,
    SheetStockSection,
    SheetCutListSection,
    JobSettingsSection,
    CuttingPlanView,
    SheetCuttingPlanView,
    ImportCutListDialog,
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
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);
  private readonly toasts = inject(ToastStore);

  private readonly cuttingPlan = viewChild(CuttingPlanView);
  private readonly sheetCuttingPlan = viewChild(SheetCuttingPlanView);
  private readonly importDialog = viewChild.required(ImportCutListDialog);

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

  /** Whether the Import dialog of the Cut List is open. */
  protected readonly importing = signal(false);

  /** The messages that explain the Generate action: why it is blocked, or that it failed. */
  protected readonly generateDescription = computed(() => {
    const ids = [
      ...(this.request().request.ok ? [] : ['generate-blocked']),
      ...(this.generation() === 'failed' ? ['generate-failed'] : []),
    ];
    return ids.length > 0 ? ids.join(' ') : null;
  });

  /** What the live region beside New Job says, and the Job it says it about. */
  private readonly announcement = signal<
    { readonly message: Announcement; readonly about: InputSnapshot } | undefined
  >(undefined);

  /**
   * What the live region beside New Job says: that a new Job started or the shared Job opened,
   * until the Job changes, so the page never says so about a Job the woodworker has since changed.
   */
  protected readonly announced = computed(() => {
    const announcement = this.announcement();
    return announcement?.about === this.job.inputSnapshot() ? announcement.message : undefined;
  });

  /** What the Job Link of the Job in progress is written from, as it is now. */
  private readonly jobLinkSource = computed<JobLinkSource>(() => ({
    job: this.job.jobToSave(),
    jobSettingsDefaults: this.jobSettingsDefaults(),
  }));

  /**
   * The Job Link data of the Job in progress, written ahead whenever the Job changes. Share opens
   * the share sheet or writes to the clipboard only while the press still counts as the
   * woodworker's, and some browsers stop counting it sooner than writing the link could take.
   */
  private writtenJobLink: { readonly source: JobLinkSource; readonly data: string } | undefined;

  constructor() {
    effect(() => {
      const source = this.jobLinkSource();
      // The page is not stable until the link is written.
      const done = this.pendingTasks.add();
      void writeJobLink(source.job, source.jobSettingsDefaults)
        .then((data) => {
          this.writtenJobLink = { source, data };
        })
        .finally(done);
    });

    const link = jobLinkIn(this.route.snapshot.data);
    const sharedJob = link?.job;
    // With nothing to lose, the link's Job opens before the page shows.
    const opensAtOnce = sharedJob !== undefined && !untracked(this.job.hasEntries);
    if (opensAtOnce) {
      this.openSharedJob(sharedJob);
    } else if (sharedJob === undefined) {
      this.generateRestoredPlan();
    }
    if (link !== undefined) {
      afterNextRender(
        () => {
          void this.settleJobLink(opensAtOnce ? undefined : sharedJob, sharedJob === undefined);
        },
        { injector: this.injector },
      );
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
    this.announce('newJobStarted');
  }

  /**
   * Share: hands the Job Link of the Job in progress to the device's share sheet when the browser
   * offers one, or else copies it and says so in a toast (ADR 0011). Cancelling the share sheet
   * says nothing, and focus stays on the Share button pressed.
   */
  protected async share(): Promise<void> {
    const done = this.pendingTasks.add();
    try {
      const url = this.jobLinkUrl(await this.jobLinkData());
      if (await this.openShareSheet(url)) {
        return;
      }
      this.toasts.show(
        (await this.copyToClipboard(url)) ? SHARE_TOASTS.copied : SHARE_TOASTS.copyFailed,
      );
    } finally {
      done();
    }
  }

  /**
   * Export: downloads the Cut List as typed, as a CSV file in the app's language, and shows
   * nothing more. It changes nothing in the Job or the Settings.
   */
  protected exportCutList(): void {
    const language = this.settings.language();
    const file =
      this.job.cuttingType() === 'sheet'
        ? writeCutListCsv({
            cuttingType: 'sheet',
            entries: this.job.sheetCutList(),
            language,
          })
        : writeCutListCsv({ cuttingType: 'linear', entries: this.job.cutList(), language });
    const url = URL.createObjectURL(new Blob([file.content], { type: 'text/csv;charset=utf-8' }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = file.fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Import: replaces the Cut List with the one read from `text`, closes the Import dialog (focus
   * goes back to Import) and says how many Parts came in, and to check the marked ones when any
   * has an error. Unreadable text changes nothing, and the dialog's field shows why.
   */
  protected importCutList(text: string): void {
    const result = this.job.importCutList(text);
    if (result.state === 'unreadable') {
      this.importDialog().showUnreadable();
      return;
    }
    this.importing.set(false);
    this.toasts.show({
      key: IMPORT_TOAST_KEY,
      variant: 'success',
      title: { key: 'cutListImport.title' },
      description: {
        key: result.withErrors
          ? 'cutListImport.descriptionWithErrors'
          : 'cutListImport.description',
        params: { n: result.entries },
      },
    });
  }

  /** The Job Link data of the Job in progress: the one written ahead, unless the Job changed since. */
  private async jobLinkData(): Promise<string> {
    const source = this.jobLinkSource();
    const written = this.writtenJobLink;
    return written?.source === source
      ? written.data
      : writeJobLink(source.job, source.jobSettingsDefaults);
  }

  /** The full address of the Job Link with `data`, to open on any device. */
  private jobLinkUrl(data: string): string {
    const tree = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: { [JOB_LINK_PARAMETER]: data },
    });
    const path = this.location.prepareExternalUrl(this.router.serializeUrl(tree));
    return new URL(path, this.document.baseURI).href;
  }

  /**
   * Opens the device's share sheet with `url`. Whether it took it: shared, or cancelled by the
   * woodworker. `false` when the browser offers no share sheet or it could not open.
   */
  private async openShareSheet(url: string): Promise<boolean> {
    const navigator = this.document.defaultView?.navigator;
    if (typeof navigator?.share !== 'function') {
      return false;
    }
    try {
      await navigator.share({ url });
      return true;
    } catch (error) {
      return error instanceof DOMException && error.name === 'AbortError';
    }
  }

  /** Copies `url` to the clipboard. Whether it was copied: `false` with no clipboard or when it refuses. */
  private async copyToClipboard(url: string): Promise<boolean> {
    const clipboard = this.document.defaultView?.navigator.clipboard;
    try {
      await clipboard?.writeText(url);
      return clipboard !== undefined;
    } catch {
      return false;
    }
  }

  /**
   * Removes the Job Link from the address, so a reload or Back does not apply it again (ADR 0011),
   * then asks whether `sharedJob` replaces the Job in progress, when it has to. Cancelling keeps
   * that Job, and its Cutting Plan comes back as it would without the link.
   */
  private async settleJobLink(sharedJob: SavedJob | undefined, unreadable: boolean): Promise<void> {
    // The page is not stable until the question is asked.
    const done = this.pendingTasks.add();
    let question: Pick<ConfirmOptions, 'heading' | 'message' | 'confirmLabel'>;
    try {
      // Before asking: the confirmation closes on any navigation.
      await this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { [JOB_LINK_PARAMETER]: null },
        queryParamsHandling: 'merge',
        preserveFragment: true,
        replaceUrl: true,
      });
      if (unreadable) {
        this.toasts.show({
          key: 'job-link-unreadable',
          variant: 'error',
          title: { key: 'app.jobLinkUnreadable.title' },
          description: { key: 'app.jobLinkUnreadable.description' },
        });
      }
      if (sharedJob === undefined) {
        return;
      }
      question = await this.jobLinkQuestion();
    } finally {
      done();
    }
    const confirmed = await this.confirm.confirm({ ...question, variant: 'danger' });
    if (confirmed) {
      this.openSharedJob(sharedJob);
    } else {
      this.generateRestoredPlan();
    }
  }

  /**
   * Whether a Job Link replaces the Job in progress, asked once the Tool's translations are
   * loaded: it is asked from here, not from the template, as soon as the page shows.
   */
  private async jobLinkQuestion(): Promise<
    Pick<ConfirmOptions, 'heading' | 'message' | 'confirmLabel'>
  > {
    // The keys are in the Tool's scope, named as its third argument so `pnpm i18n:check` sees them.
    const [heading, message, confirmLabel] = await Promise.all([
      firstValueFrom(
        this.transloco.selectTranslate<string>('jobLink.confirm.heading', {}, 'cut-optimizer'),
      ),
      firstValueFrom(
        this.transloco.selectTranslate<string>('jobLink.confirm.message', {}, 'cut-optimizer'),
      ),
      firstValueFrom(
        this.transloco.selectTranslate<string>('jobLink.confirm.action', {}, 'cut-optimizer'),
      ),
    ]);
    return { heading, message, confirmLabel };
  }

  /**
   * Opens the Job of a Job Link as the Job in progress, generating its Cutting Plan again when it
   * had an up-to-date one, and says so.
   */
  private openSharedJob(sharedJob: SavedJob): void {
    this.job.openJob(sharedJob);
    this.generateRestoredPlan();
    this.announce('sharedJobOpened');
  }

  /**
   * A Job opened with an up-to-date Cutting Plan generates it again, as Generate does, but without
   * moving focus: the woodworker did not ask for it.
   */
  private generateRestoredPlan(): void {
    if (untracked(this.job.cuttingPlanToRestore)) {
      void this.generate({ focus: false });
    }
  }

  /**
   * Says `message` in the live region beside New Job, about the Job as it is now. A change of Job
   * empties the region first; it is filled after that render, so the same message twice in a row
   * changes its text and is announced again.
   */
  private announce(message: Announcement): void {
    const about = this.job.inputSnapshot();
    afterNextRender(
      () => {
        this.announcement.set({ message, about });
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
