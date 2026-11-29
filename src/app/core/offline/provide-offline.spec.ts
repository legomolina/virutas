import { TestBed } from '@angular/core/testing';
import type { UnrecoverableStateEvent, VersionEvent } from '@angular/service-worker';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { provideOffline, RELOAD_PAGE } from './provide-offline';

/** A service worker that reports whatever the test tells it to. */
class FakeSwUpdate {
  readonly isEnabled = true;
  readonly versionUpdates = new Subject<VersionEvent>();
  readonly unrecoverable = new Subject<UnrecoverableStateEvent>();
  readonly activateUpdate = vi.fn();
}

function setUp(): { worker: FakeSwUpdate; reloadPage: ReturnType<typeof vi.fn> } {
  const worker = new FakeSwUpdate();
  const reloadPage = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideOffline(),
      { provide: SwUpdate, useValue: worker },
      { provide: RELOAD_PAGE, useValue: reloadPage },
    ],
  });
  // Creating the injector runs the provider.
  TestBed.inject(SwUpdate);
  return { worker, reloadPage };
}

describe('provideOffline', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('reloads the page when the service worker reaches an unrecoverable state', () => {
    const { worker, reloadPage } = setUp();

    worker.unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'Cached files are corrupt' });

    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it('leaves a downloaded version for the next launch instead of reloading', () => {
    const { worker, reloadPage } = setUp();

    worker.versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'new' } });
    worker.versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });

    expect(worker.activateUpdate).not.toHaveBeenCalled();
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('stops watching the service worker once the app is destroyed', () => {
    const { worker, reloadPage } = setUp();

    TestBed.resetTestingModule();
    worker.unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'Cached files are corrupt' });

    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('does not register the service worker in development, as with the dev server', () => {
    // jsdom has no service workers: give it some, so only development mode can turn them off.
    const serviceWorker = Object.assign(new EventTarget(), {
      controller: null,
      register: vi.fn(),
      getRegistration: vi.fn(),
    });
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator) as Navigator, { serviceWorker }),
    );
    TestBed.configureTestingModule({ providers: [provideOffline()] });

    expect(TestBed.inject(SwUpdate).isEnabled).toBe(false);
  });
});
