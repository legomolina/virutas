import type { EnvironmentProviders } from '@angular/core';
import {
  DOCUMENT,
  DestroyRef,
  effect,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';
import { SettingsStore } from '../settings/settings-store';

/**
 * The one owner of `data-theme` on `<html>`, which `tokens.css` honours over
 * `prefers-color-scheme`: the Theme's Light or Dark, or no attribute for System.
 *
 * Printing is always light, whatever the Theme: paper is white, so light text from the dark theme
 * would be unreadable on it. While the page is printed (or print media is emulated) the attribute
 * is `light`, and afterwards it is whatever the Theme is by then, even if it changed meanwhile.
 *
 * Applied in the app initializer, before the first render.
 */
export function provideTheme(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      const settings = inject(SettingsStore);
      const document = inject(DOCUMENT);
      const root = document.documentElement;
      let printing = false;

      const apply = (): void => {
        const theme = printing ? 'light' : settings.theme();
        if (theme === 'system') {
          root.removeAttribute('data-theme');
        } else {
          root.setAttribute('data-theme', theme);
        }
      };
      apply();
      effect(apply);

      const window = document.defaultView;
      if (window === null) {
        return;
      }
      const setPrinting = (value: boolean): void => {
        if (printing !== value) {
          printing = value;
          apply();
        }
      };
      const startPrinting = (): void => {
        setPrinting(true);
      };
      const stopPrinting = (): void => {
        setPrinting(false);
      };
      const followPrintMedia = (event: MediaQueryListEvent): void => {
        setPrinting(event.matches);
      };

      const printMedia = window.matchMedia('print');
      window.addEventListener('beforeprint', startPrinting);
      window.addEventListener('afterprint', stopPrinting);
      printMedia.addEventListener('change', followPrintMedia);
      inject(DestroyRef).onDestroy(() => {
        window.removeEventListener('beforeprint', startPrinting);
        window.removeEventListener('afterprint', stopPrinting);
        printMedia.removeEventListener('change', followPrintMedia);
      });
    }),
  ]);
}
