import type { EnvironmentProviders } from '@angular/core';
import { inject, makeEnvironmentProviders, provideAppInitializer } from '@angular/core';
import { InstallStore } from './install-store';

/**
 * Creates the `InstallStore` at start-up, before any page asks for it, so it
 * catches the browser's install prompt, which fires once, early (ADR 0009).
 */
export function provideInstall(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      inject(InstallStore);
    }),
  ]);
}
