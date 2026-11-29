import type { EnvironmentProviders } from '@angular/core';
import {
  DestroyRef,
  DOCUMENT,
  inject,
  InjectionToken,
  isDevMode,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { provideServiceWorker, SwUpdate } from '@angular/service-worker';

/** Reloads the page. A token so specs can watch it: jsdom cannot reload. */
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const { location } = inject(DOCUMENT);
    return (): void => {
      location.reload();
    };
  },
});

/**
 * Makes the app work offline after one visit with a connection (ADR 0006): the Angular service
 * worker precaches the whole app (`ngsw-config.json`). It is registered in production builds only,
 * so in production and every PR preview, never by the dev server.
 *
 * A new version is applied on the next launch: nothing here activates it. The one exception is an
 * unrecoverable service worker state (cached files it can no longer serve), which only a reload
 * resolves.
 */
export function provideOffline(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      // Registering waits until the first page has rendered, so precaching never slows it down.
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideEnvironmentInitializer(() => {
      const reloadPage = inject(RELOAD_PAGE);
      const subscription = inject(SwUpdate).unrecoverable.subscribe(() => {
        reloadPage();
      });
      inject(DestroyRef).onDestroy(() => {
        subscription.unsubscribe();
      });
    }),
  ]);
}
