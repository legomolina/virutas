import { Component, computed, inject } from '@angular/core';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import { isLang, LANGUAGE_OPTIONS } from '../../core/i18n/langs';
import { SettingsStore } from '../../core/settings/settings-store';
import type { SelectOption } from '../../shared/ui/select/select';
import { Select } from '../../shared/ui/select/select';

/** The bottom of every page: what the app does with your data, and the language and Theme pickers. */
@Component({
  selector: 'wt-site-footer',
  imports: [Select, TranslocoPipe],
  templateUrl: './site-footer.html',
  styleUrl: './site-footer.css',
})
export class SiteFooter {
  private readonly settings = inject(SettingsStore);

  private readonly system = translateSignal('settings.theme.system');

  private readonly light = translateSignal('settings.theme.light');

  private readonly dark = translateSignal('settings.theme.dark');

  protected readonly languages = LANGUAGE_OPTIONS;

  protected readonly language = this.settings.language;

  protected readonly themes = computed<readonly SelectOption[]>(() => [
    { value: 'system', label: this.system() },
    { value: 'light', label: this.light() },
    { value: 'dark', label: this.dark() },
  ]);

  protected readonly theme = this.settings.theme;

  protected chooseLanguage(language: string): void {
    if (isLang(language)) {
      this.settings.setLanguage(language);
    }
  }

  protected chooseTheme(theme: string): void {
    const chosen = this.themes().find((option) => option.value === theme);
    if (chosen?.value === 'system' || chosen?.value === 'light' || chosen?.value === 'dark') {
      this.settings.setTheme(chosen.value);
    }
  }
}
