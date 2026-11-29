import { TestBed } from '@angular/core/testing';
import type { UnrecoverableStateEvent, VersionEvent } from '@angular/service-worker';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import type { Mock } from 'vitest';
import en from '../../../../public/i18n/en.json';
import es from '../../../../public/i18n/es.json';
import { translationAt } from '../../../testing/tool-pages';
import type { Lang } from '../i18n/langs';
import { LANGS } from '../i18n/langs';
import { ToastStore } from '../toast/toast-store';
import { provideOffline, RELOAD_PAGE } from './provide-offline';

const TRANSLATIONS: Readonly<Record<Lang, unknown>> = { en, es };

/** A service worker that reports whatever the test tells it to. */
class FakeSwUpdate {
  readonly isEnabled: boolean;
  readonly versionUpdates = new Subject<VersionEvent>();
  readonly unrecoverable = new Subject<UnrecoverableStateEvent>();
  readonly activateUpdate = vi.fn(async () => Promise.resolve(true));
  readonly checkForUpdate: Mock<() => Promise<boolean>>;

  constructor({
    isEnabled = true,
    checkForUpdate = async (): Promise<boolean> => Promise.resolve(false),
  }: {
    readonly isEnabled?: boolean;
    readonly checkForUpdate?: () => Promise<boolean>;
  }) {
    this.isEnabled = isEnabled;
    this.checkForUpdate = vi.fn(checkForUpdate);
  }
}

/** Reports that a new version has downloaded and is ready to be applied. */
function versionReady(worker: FakeSwUpdate, hash = 'new'): void {
  worker.versionUpdates.next({
    type: 'VERSION_READY',
    currentVersion: { hash: 'old' },
    latestVersion: { hash },
  });
}

/** The page goes to the background (`hidden`) or comes back to the foreground (`visible`). */
function becomes(visibility: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibility });
  document.dispatchEvent(new Event('visibilitychange'));
}

/** Chooses the action labelled `labelKey` in the first open toast, as the shell does. */
function choose(labelKey: string): void {
  const store = TestBed.inject(ToastStore);
  const toast = store.toasts().at(0);
  const action = toast?.actions?.find((candidate) => candidate.label.key === labelKey);
  if (!toast || !action) {
    throw new Error(`No open toast with the action ${labelKey}.`);
  }
  store.choose({ id: toast.id, action });
}

function setUp(options: ConstructorParameters<typeof FakeSwUpdate>[0] = {}): {
  worker: FakeSwUpdate;
  reloadPage: Mock<() => void>;
} {
  const worker = new FakeSwUpdate(options);
  const reloadPage = vi.fn<() => void>();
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
    // Back to jsdom's own visibility.
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('reloads the page when the service worker reaches an unrecoverable state', () => {
    const { worker, reloadPage } = setUp();

    worker.unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'Cached files are corrupt' });

    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it('checks for a new version when the app starts', () => {
    const { worker } = setUp();

    expect(worker.checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it('checks for a new version again whenever the app comes back to the foreground', () => {
    const { worker } = setUp();

    becomes('hidden');
    becomes('visible');
    becomes('hidden');
    becomes('visible');

    expect(worker.checkForUpdate).toHaveBeenCalledTimes(3);
  });

  it('shows nothing when checking fails, as it does offline', async () => {
    const { worker } = setUp({ checkForUpdate: async () => Promise.reject(new Error('Offline')) });
    becomes('visible');
    await Promise.resolve();

    expect(worker.checkForUpdate).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
  });

  it('shows nothing while a new version is only downloading', () => {
    const { worker } = setUp();

    worker.versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'new' } });

    expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
  });

  it('offers a downloaded version in an info toast with a Reload action, applying nothing yet', () => {
    const { worker, reloadPage } = setUp();

    versionReady(worker);

    const toasts = TestBed.inject(ToastStore).toasts();
    expect(
      toasts.map(({ key, variant, title, description, actions }) => ({
        key,
        variant,
        title,
        description,
        actions: actions?.map((action) => action.label),
      })),
    ).toEqual([
      {
        key: 'app-update',
        variant: 'info',
        title: { key: 'app.update.title' },
        description: { key: 'app.update.description' },
        actions: [{ key: 'app.update.reload' }],
      },
    ]);
    expect(worker.activateUpdate).not.toHaveBeenCalled();
    expect(reloadPage).not.toHaveBeenCalled();
  });

  // The keys are plain strings, invisible to `pnpm i18n:check`: check them here.
  it("has the update toast's text translated in every language", () => {
    const { worker } = setUp();
    versionReady(worker);

    const keys = TestBed.inject(ToastStore)
      .toasts()
      .flatMap(({ title, description, actions }) => [
        title.key,
        description?.key,
        ...(actions ?? []).map((action) => action.label.key),
      ]);
    const untranslated = keys
      .flatMap((key) => LANGS.map((lang) => ({ lang, key: key ?? 'missing' })))
      .filter(({ lang, key }) => translationAt(TRANSLATIONS[lang], key) === undefined)
      .map(({ lang, key }) => `${lang}: ${key}`);

    expect(keys).toHaveLength(3);
    expect(untranslated).toEqual([]);
  });

  it('offers a new version in one toast, however many times it is reported', () => {
    const { worker } = setUp();

    versionReady(worker);
    versionReady(worker, 'newer');

    expect(TestBed.inject(ToastStore).toasts()).toHaveLength(1);
  });

  it('applies the new version and then reloads when Reload is chosen', async () => {
    const { worker, reloadPage } = setUp();
    const order: string[] = [];
    worker.activateUpdate.mockImplementation(async () => {
      order.push('activate');
      return Promise.resolve(true);
    });
    reloadPage.mockImplementation(() => {
      order.push('reload');
    });
    versionReady(worker);

    choose('app.update.reload');
    await vi.waitFor(() => {
      expect(order).toEqual(['activate', 'reload']);
    });
    expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
  });

  it('still reloads, to the new version, when applying it fails', async () => {
    const { worker, reloadPage } = setUp();
    worker.activateUpdate.mockRejectedValue(new Error('Already active'));
    versionReady(worker);

    choose('app.update.reload');

    await vi.waitFor(() => {
      expect(reloadPage).toHaveBeenCalledTimes(1);
    });
  });

  it('leaves the new version for the next launch when the toast is dismissed', () => {
    const { worker, reloadPage } = setUp();
    versionReady(worker);
    const store = TestBed.inject(ToastStore);

    store.dismiss(store.toasts()[0]?.id ?? -1);

    expect(store.toasts()).toEqual([]);
    expect(worker.activateUpdate).not.toHaveBeenCalled();
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('stops checking for and offering new versions once the app is destroyed', () => {
    const { worker } = setUp();
    const store = TestBed.inject(ToastStore);

    TestBed.resetTestingModule();
    becomes('visible');
    versionReady(worker);

    expect(worker.checkForUpdate).toHaveBeenCalledTimes(1);
    expect(store.toasts()).toEqual([]);
  });

  it('neither checks nor offers versions when the service worker is off', () => {
    const { worker } = setUp({ isEnabled: false });

    becomes('visible');
    versionReady(worker);

    expect(worker.checkForUpdate).not.toHaveBeenCalled();
    expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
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
