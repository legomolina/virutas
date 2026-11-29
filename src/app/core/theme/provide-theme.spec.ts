import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  FakeSettingsStorage,
  provideFakeSettingsStorage,
} from '../../../testing/fake-settings-storage';
import { translocoTesting } from '../../../testing/transloco-testing';
import { SettingsStore } from '../settings/settings-store';
import { provideTheme } from './provide-theme';

/** A stand-in for the browser's `print` media query, which jsdom does not evaluate. */
class PrintMedia extends EventTarget {
  matches = false;

  /** Switches print media on or off, as print preview or an emulated media type does. */
  set(matches: boolean): void {
    this.matches = matches;
    this.dispatchEvent(Object.assign(new Event('change'), { matches }));
  }
}

function setUp(saved?: unknown): {
  root: HTMLElement;
  printMedia: PrintMedia;
  store: SettingsStore;
  storage: FakeSettingsStorage;
} {
  const printMedia = new PrintMedia();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => (query === 'print' ? printMedia : undefined)),
  );
  const storage = new FakeSettingsStorage(saved);
  TestBed.configureTestingModule({
    imports: [translocoTesting()],
    providers: [provideFakeSettingsStorage(storage), provideTheme()],
  });
  // Creating the injector runs the provider.
  const store = TestBed.inject(SettingsStore);
  return { root: TestBed.inject(DOCUMENT).documentElement, printMedia, store, storage };
}

describe('provideTheme', () => {
  beforeEach(() => {
    // <html> outlives each test: start with no forced theme.
    document.documentElement.removeAttribute('data-theme');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('leaves data-theme off for System', () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    const { root } = setUp();

    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it.each(['light', 'dark'] as const)('applies a saved %s Theme at start-up', (theme) => {
    const { root } = setUp({ version: 1, theme });

    expect(root.getAttribute('data-theme')).toBe(theme);
  });

  it('follows the Theme as it changes, and removes data-theme for System', () => {
    const { root, store } = setUp();

    store.setTheme('dark');
    TestBed.tick();
    expect(root.getAttribute('data-theme')).toBe('dark');

    store.setTheme('light');
    TestBed.tick();
    expect(root.getAttribute('data-theme')).toBe('light');

    store.setTheme('system');
    TestBed.tick();
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('follows a Theme changed in another tab', () => {
    const { root, storage } = setUp();

    storage.changeInAnotherTab({ version: 1, theme: 'dark' });
    TestBed.tick();

    expect(root.getAttribute('data-theme')).toBe('dark');
  });

  it('prints in the light theme and goes back to the Theme afterwards', () => {
    const { root } = setUp({ version: 1, theme: 'dark' });

    window.dispatchEvent(new Event('beforeprint'));
    expect(root.getAttribute('data-theme')).toBe('light');

    window.dispatchEvent(new Event('afterprint'));
    expect(root.getAttribute('data-theme')).toBe('dark');
  });

  it('prints in the light theme for System too, then removes data-theme', () => {
    const { root } = setUp();

    window.dispatchEvent(new Event('beforeprint'));
    expect(root.getAttribute('data-theme')).toBe('light');

    window.dispatchEvent(new Event('afterprint'));
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('uses the light theme while print media is on, as when it is emulated', () => {
    const { root, printMedia } = setUp({ version: 1, theme: 'dark' });

    printMedia.set(true);
    expect(root.getAttribute('data-theme')).toBe('light');

    printMedia.set(false);
    expect(root.getAttribute('data-theme')).toBe('dark');
  });

  it('keeps a Theme changed while printing once printing ends', () => {
    const { root, storage } = setUp({ version: 1, theme: 'dark' });

    window.dispatchEvent(new Event('beforeprint'));
    storage.changeInAnotherTab({ version: 1, theme: 'light' });
    TestBed.tick();
    expect(root.getAttribute('data-theme')).toBe('light');

    storage.changeInAnotherTab({ version: 1 });
    TestBed.tick();
    expect(root.getAttribute('data-theme')).toBe('light');

    window.dispatchEvent(new Event('afterprint'));
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('stops following printing once the app is destroyed', () => {
    const { root, printMedia } = setUp();

    TestBed.resetTestingModule();
    window.dispatchEvent(new Event('beforeprint'));
    printMedia.set(true);

    expect(root.hasAttribute('data-theme')).toBe(false);
  });
});
