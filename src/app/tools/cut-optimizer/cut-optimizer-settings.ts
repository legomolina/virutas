import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { provideTranslocoScope, TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  cutOptimizerDefaults,
  sheetCutOptimizerDefaults,
} from '../../core/settings/cut-optimizer-defaults.calc';
import type {
  CutOptimizerSetting,
  SheetCutOptimizerSetting,
} from '../../core/settings/settings-store';
import { SettingsStore } from '../../core/settings/settings-store';
import { LengthSettingField } from './components/length-setting-field/length-setting-field';

/**
 * The Cut Optimizer's section of the settings page: the defaults new jobs start from, one set
 * per Cutting Type (ADR 0007). The page puts it under the Tool's name, so it renders only the
 * explanation and the two groups.
 */
@Component({
  selector: 'wt-cut-optimizer-settings',
  imports: [LengthSettingField, TranslocoPipe],
  templateUrl: './cut-optimizer-settings.html',
  styleUrl: './cut-optimizer-settings.css',
  providers: [provideTranslocoScope('cut-optimizer')],
})
export class CutOptimizerSettings {
  protected readonly settings = inject(SettingsStore);

  /**
   * The Tool's translations, set once its scope has loaded. The fields wait for them so they
   * never appear without a label.
   */
  protected readonly translations = toSignal(
    inject(TranslocoService).selectTranslation('cut-optimizer'),
  );

  /** What applies to Linear under the preferred Unit System when the user has set nothing. */
  protected readonly fallback = computed(() => cutOptimizerDefaults(this.settings.unitSystem()));

  /** What applies to Sheet under the preferred Unit System when the user has set nothing. */
  protected readonly sheetFallback = computed(() =>
    sheetCutOptimizerDefaults(this.settings.unitSystem()),
  );

  /** The Linear value the user set, or `undefined` while the default applies. */
  protected userValue(setting: CutOptimizerSetting): number | undefined {
    if (!this.settings.cutOptimizerSetByUser()[setting]) {
      return undefined;
    }
    const current = this.settings.cutOptimizerDefaults();
    return {
      kerf: current.kerfMillimetres,
      trim: current.trimMillimetres,
      minimumOffcutLength: current.minimumOffcutLengthMillimetres,
    }[setting];
  }

  /** The Sheet value the user set, or `undefined` while the default applies. */
  protected sheetUserValue(setting: SheetCutOptimizerSetting): number | undefined {
    if (!this.settings.sheetCutOptimizerSetByUser()[setting]) {
      return undefined;
    }
    const current = this.settings.sheetCutOptimizerDefaults();
    return {
      kerf: current.kerfMillimetres,
      trim: current.trimMillimetres,
      minimumOffcutLength: current.minimumOffcutLengthMillimetres,
      minimumOffcutWidth: current.minimumOffcutWidthMillimetres,
    }[setting];
  }
}
