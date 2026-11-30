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
import { filter } from 'rxjs';
import { ToastStore } from '../toast/toast-store';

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
 * Checks for a new version on start-up and whenever the app comes back to the
 * foreground, and offers each downloaded one in the update toast. Runs in an
 * injection context.
 */
function offerNewVersions(worker: SwUpdate, reloadPage: () => void): void {
  const document = inject(DOCUMENT);
  const toasts = inject(ToastStore);
  const reload = (): void => {
    // Reloading loads the new version even if activating it fails.
    void worker
      .activateUpdate()
      .finally(reloadPage)
      .catch(() => undefined);
  };
  const versionReady = worker.versionUpdates
    .pipe(filter((event) => event.type === 'VERSION_READY'))
    .subscribe(() => {
      // The same key: a version reported again, or a newer one, replaces the open toast.
      toasts.show({
        key: 'app-update',
        variant: 'info',
        title: { key: 'app.update.title' },
        description: { key: 'app.update.description' },
        actions: [{ label: { key: 'app.update.reload' }, run: reload }],
      });
    });
  const check = (): void => {
    // Offline the check fails: say nothing, and try again next time.
    worker.checkForUpdate().catch(() => undefined);
  };
  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') {
      check();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  inject(DestroyRef).onDestroy(() => {
    versionReady.unsubscribe();
    document.removeEventListener('visibilitychange', onVisibilityChange);
  });
  check();
}

/**
 * Makes the app work offline after one visit with a connection (ADR 0006): the Angular service
 * worker precaches the whole app (`ngsw-config.json`). It is registered in production builds only,
 * so in production and every PR preview, never by the dev server.
 *
 * It checks for a new version when the app starts and whenever it comes back to the foreground;
 * offline, the check fails silently. A downloaded version is offered in a toast whose Reload action
 * applies it and reloads. Nothing else applies it: a dismissed toast leaves it for the next launch.
 * The one exception is an unrecoverable service worker state (cached files it can no longer
 * serve), which only a reload resolves.
 */
export function provideOffline(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      // Registering waits until the first page has rendered, so precaching never slows it down.
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideEnvironmentInitializer(() => {
      const worker = inject(SwUpdate);
      const reloadPage = inject(RELOAD_PAGE);
      const subscription = worker.unrecoverable.subscribe(() => {
        reloadPage();
      });
      inject(DestroyRef).onDestroy(() => {
        subscription.unsubscribe();
      });
      if (worker.isEnabled) {
        offerNewVersions(worker, reloadPage);
      }
    }),
  ]);
}
