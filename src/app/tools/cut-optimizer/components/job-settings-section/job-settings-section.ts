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
import type { SheetJobSetting, SheetJobSettingsTexts } from '../../job-settings.calc';
import { readJobSettings, readSheetJobSettings } from '../../job-settings.calc';

/**
 * The job settings of the Cut Optimizer: the Kerf, Trim and minimum Offcut Length of this job,
 * and its minimum Offcut Width in a Sheet job. Each shows its default until the woodworker changes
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

  /** The Strategy the Cutting Plan is built with. */
  readonly strategy = model.required<StrategyId>();

  protected edit(setting: SheetJobSetting, text: string): void {
    this.edits.update((edits) => ({ ...edits, [setting]: text }));
  }

  protected choose(strategy: string): void {
    if (isStrategyId(strategy)) {
      this.strategy.set(strategy);
    }
  }
}
