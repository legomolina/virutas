import { Component, computed, input, model } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import type { CuttingType } from '../../../../core/settings/cut-optimizer-defaults.calc';
import type { UnitSystem } from '../../../../shared/measurement/unit-system';
import { SelectField } from '../../../../shared/ui/select-field/select-field';
import { TextField } from '../../../../shared/ui/text-field/text-field';
import type { StrategyId } from '../../cut-optimizer.calc';
import { isStrategyId } from '../../cut-optimizer.calc';
import type { JobSettingsEdits } from '../../cut-optimizer.store';
import type { SheetStrategyId } from '../../sheet-cutting.calc';
import { isSheetStrategyId } from '../../sheet-cutting.calc';
import type { SheetJobSetting, SheetJobSettingsTexts } from '../../job-settings.calc';
import { readJobSettings, readSheetJobSettings } from '../../job-settings.calc';

/** The translation key of the hint of each Linear Strategy. */
const STRATEGY_HINTS: Readonly<Record<StrategyId, string>> = {
  'fewest-stock': 'cutOptimizer.jobSettings.strategy.fewestStock.hint',
  'largest-offcut': 'cutOptimizer.jobSettings.strategy.largestOffcut.hint',
};

/** The translation key of the hint of each Sheet Strategy. */
const SHEET_STRATEGY_HINTS: Readonly<Record<SheetStrategyId, string>> = {
  'fewest-stock': 'cutOptimizer.jobSettings.strategy.fewestStock.sheetHint',
  'simplest-cutting': 'cutOptimizer.jobSettings.strategy.simplestCutting.hint',
};

/**
 * The job settings of the Cut Optimizer: the Kerf, Trim and minimum Offcut Length of this job,
 * its minimum Offcut Width in a Sheet job, and its Strategy, chosen among those of its Cutting Type
 * with a hint on what the chosen one optimizes. Each shows its default until the woodworker changes
 * it here, which never changes the default. Each value that cannot be used shows a message on its
 * own field.
 */
@Component({
  selector: 'wt-job-settings-section',
  imports: [RouterLink, TranslocoPipe, TextField, SelectField],
  templateUrl: './job-settings-section.html',
  styleUrl: './job-settings-section.css',
})
export class JobSettingsSection {
  /** The Cutting Type of the job, which decides the settings shown. */
  readonly cuttingType = input.required<CuttingType>();

  /**
   * What each setting shows until it is changed: the default of the job's Cutting Type, as text.
   * The minimum Offcut Width is needed only in a Sheet job.
   */
  readonly defaults = input.required<SheetJobSettingsTexts>();

  /** The settings the woodworker changed for this job, as typed. */
  readonly edits = model.required<JobSettingsEdits>();

  /** The preferred Unit System, which bare numbers are read in. */
  readonly unitSystem = input.required<UnitSystem>();

  protected readonly texts = computed<SheetJobSettingsTexts>(() => ({
    ...this.defaults(),
    ...this.edits(),
  }));

  protected readonly errors = computed(() =>
    this.cuttingType() === 'sheet'
      ? readSheetJobSettings(this.texts(), this.unitSystem()).errors
      : readJobSettings(this.texts(), this.unitSystem()).errors,
  );

  /** The Strategy a Linear job's Cutting Plan is built with. */
  readonly strategy = model.required<StrategyId>();

  /** The Strategy a Sheet job's Cutting Plan is built with. */
  readonly sheetStrategy = model.required<SheetStrategyId>();

  /** The translation key of the hint on what the chosen Strategy optimizes. */
  protected readonly strategyHint = computed(() =>
    this.cuttingType() === 'sheet'
      ? SHEET_STRATEGY_HINTS[this.sheetStrategy()]
      : STRATEGY_HINTS[this.strategy()],
  );

  protected edit(setting: SheetJobSetting, text: string): void {
    this.edits.update((edits) => ({ ...edits, [setting]: text }));
  }

  /** Sets the Strategy of the job's Cutting Type, when `strategy` is one of its own. */
  protected choose(strategy: string): void {
    if (this.cuttingType() === 'sheet') {
      if (isSheetStrategyId(strategy)) {
        this.sheetStrategy.set(strategy);
      }
    } else if (isStrategyId(strategy)) {
      this.strategy.set(strategy);
    }
  }
}
