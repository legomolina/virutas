import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Mock } from 'vitest';
import { InstallStore } from './install-store';
import { provideInstall } from './provide-install';

/** What the browser's `beforeinstallprompt` event carries: a prompt to show and the woodworker's answer to it. */
interface FakeInstallPrompt extends Event {
  readonly prompt: Mock<() => Promise<void>>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/** Fires `beforeinstallprompt`, as a browser that can install Virutas does, answered with `outcome`. */
function offerPrompt(outcome: 'accepted' | 'dismissed' = 'accepted'): FakeInstallPrompt {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => Promise.resolve()),
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  });
  window.dispatchEvent(event);
  return event;
}

/** Runs the page as an installed app (`display-mode: standalone`), or in a browser tab. */
function displayMode(standalone: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: standalone && query === '(display-mode: standalone)' })),
  );
}

function setUp(): InstallStore {
  TestBed.configureTestingModule({ providers: [provideInstall()] });
  return TestBed.inject(InstallStore);
}

describe('InstallStore', () => {
  beforeEach(() => {
    displayMode(false);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('is not installed and has no prompt in a browser tab that has offered none', () => {
    const store = setUp();

    expect(store.installed()).toBe(false);
    expect(store.promptAvailable()).toBe(false);
  });

  it("keeps the browser's install prompt, instead of letting the browser show its own", () => {
    const store = setUp();

    const event = offerPrompt();

    expect(store.promptAvailable()).toBe(true);
    expect(event.defaultPrevented).toBe(true);
  });

  it('captures the prompt at start-up, before anything asks the store for it', () => {
    TestBed.configureTestingModule({ providers: [provideInstall()] });
    TestBed.inject(ApplicationInitStatus);

    offerPrompt();

    expect(TestBed.inject(InstallStore).promptAvailable()).toBe(true);
  });

  it('is installed while Virutas runs in standalone display mode', () => {
    displayMode(true);

    expect(setUp().installed()).toBe(true);
  });

  it('is installed while Virutas runs from the iOS Home Screen', () => {
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator) as Navigator, { standalone: true }),
    );

    expect(setUp().installed()).toBe(true);
  });

  it('is installed, with no prompt left, once the browser reports it installed', () => {
    const store = setUp();
    offerPrompt();

    window.dispatchEvent(new Event('appinstalled'));

    expect(store.installed()).toBe(true);
    expect(store.promptAvailable()).toBe(false);
  });

  it('shows the prompt and, once accepted, is installed with no prompt left', async () => {
    const store = setUp();
    const event = offerPrompt('accepted');

    const outcome = await store.prompt();

    expect(outcome).toBe('accepted');
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(store.installed()).toBe(true);
    expect(store.promptAvailable()).toBe(false);
  });

  it('drops the used prompt when it is dismissed, staying not installed', async () => {
    const store = setUp();
    const event = offerPrompt('dismissed');

    const outcome = await store.prompt();

    expect(outcome).toBe('dismissed');
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(store.installed()).toBe(false);
    expect(store.promptAvailable()).toBe(false);
  });

  it('keeps the prompt available while the browser shows it, until the woodworker answers', async () => {
    const store = setUp();
    let answer: (choice: { outcome: 'accepted' | 'dismissed'; platform: string }) => void = () =>
      undefined;
    window.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async (): Promise<void> => Promise.resolve(),
        userChoice: new Promise((resolve) => {
          answer = resolve;
        }),
      }),
    );

    const outcome = store.prompt();
    await Promise.resolve();
    expect(store.promptAvailable()).toBe(true);

    answer({ outcome: 'dismissed', platform: 'web' });
    expect(await outcome).toBe('dismissed');
    expect(store.promptAvailable()).toBe(false);
  });

  it('shows the prompt only once, even when asked again while it is showing', async () => {
    const store = setUp();
    const event = offerPrompt('dismissed');

    const outcomes = await Promise.all([store.prompt(), store.prompt()]);

    expect(outcomes).toEqual(['dismissed', 'unavailable']);
    expect(event.prompt).toHaveBeenCalledOnce();
  });

  it('has a prompt again when the browser offers one again after a dismissal', async () => {
    const store = setUp();
    offerPrompt('dismissed');
    await store.prompt();

    offerPrompt('accepted');

    expect(store.promptAvailable()).toBe(true);
    expect(await store.prompt()).toBe('accepted');
  });

  it('reports the prompt unavailable, and drops it, when the browser fails to show it', async () => {
    const store = setUp();
    const event = offerPrompt();
    event.prompt.mockRejectedValue(new DOMException('Already shown', 'InvalidStateError'));

    expect(await store.prompt()).toBe('unavailable');
    expect(store.promptAvailable()).toBe(false);
    expect(store.installed()).toBe(false);
  });

  it('shows nothing when there is no prompt to show', async () => {
    const store = setUp();

    expect(await store.prompt()).toBe('unavailable');
    expect(store.installed()).toBe(false);
  });

  it('stops listening to the browser once the app is destroyed', () => {
    const store = setUp();

    TestBed.resetTestingModule();
    offerPrompt();
    window.dispatchEvent(new Event('appinstalled'));

    expect(store.promptAvailable()).toBe(false);
    expect(store.installed()).toBe(false);
  });
});
