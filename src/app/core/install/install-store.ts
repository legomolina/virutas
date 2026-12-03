import { computed, DestroyRef, DOCUMENT, inject, Service, signal } from '@angular/core';
import type { InstallBrowser } from './install-method.calc';
import { installMethod } from './install-method.calc';

/** How the woodworker answered the browser's install prompt, or `unavailable` when none could be shown. */
export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

/**
 * The browser's `beforeinstallprompt` event (Chromium only, so not in the DOM
 * typings): it holds the install prompt until `prompt()` shows it, once.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

function isInstallPrompt(event: Event): event is BeforeInstallPromptEvent {
  return 'prompt' in event && typeof event.prompt === 'function' && 'userChoice' in event;
}

/** Whether the page runs as an installed app: its own window, or the iOS Home Screen. */
function runsInstalled(window: Window): boolean {
  // Some environments, such as jsdom, have no `matchMedia`.
  const standalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const { navigator } = window;
  return standalone || ('standalone' in navigator && navigator.standalone === true);
}

/** What `navigator` says about the browser, to tell its Install method; nothing without one. */
function describeBrowser(
  navigator: Navigator | undefined,
): Omit<InstallBrowser, 'promptAvailable'> {
  return {
    userAgent: navigator?.userAgent ?? '',
    platform: navigator?.platform ?? '',
    maxTouchPoints: navigator?.maxTouchPoints ?? 0,
  };
}

/**
 * Whether Virutas is installed and whether the browser offers its install
 * prompt (ADR 0009). The browser fires `beforeinstallprompt` once, early, so
 * `provideInstall()` creates the store at start-up to catch it; the store
 * keeps it from the browser's own install banner until `prompt()` shows it.
 * A prompt is shown at most once: the browser may offer another later.
 */
@Service()
export class InstallStore {
  /** What the browser says about itself, to tell its Install method. */
  private readonly browser = describeBrowser(inject(DOCUMENT).defaultView?.navigator);

  private readonly promptEvent = signal<BeforeInstallPromptEvent | undefined>(undefined);

  private readonly installedState = signal(false);

  /** True while the browser shows the prompt, so it is never shown twice. */
  private showing = false;

  /** Whether Virutas runs installed, or the browser has reported it installed. */
  readonly installed = this.installedState.asReadonly();

  /** Whether the browser's install prompt can be shown now. */
  readonly promptAvailable = computed(() => this.promptEvent() !== undefined);

  /** How to Install Virutas in this browser now: through its prompt while it offers one. */
  readonly method = computed(() =>
    installMethod({ ...this.browser, promptAvailable: this.promptAvailable() }),
  );

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    if (window === null) {
      return;
    }
    this.installedState.set(runsInstalled(window));
    const onPromptOffered = (event: Event): void => {
      if (isInstallPrompt(event)) {
        event.preventDefault();
        this.promptEvent.set(event);
      }
    };
    const onAppInstalled = (): void => {
      this.promptEvent.set(undefined);
      this.installedState.set(true);
    };
    window.addEventListener('beforeinstallprompt', onPromptOffered);
    window.addEventListener('appinstalled', onAppInstalled);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('beforeinstallprompt', onPromptOffered);
      window.removeEventListener('appinstalled', onAppInstalled);
    });
  }

  /**
   * Shows the browser's install prompt. It stays available while the browser
   * shows it, and is dropped once the woodworker answers, as it cannot be shown
   * again. Accepted, Virutas counts as installed. Asked again while it shows,
   * nothing more is shown.
   */
  async prompt(): Promise<InstallOutcome> {
    const event = this.promptEvent();
    if (event === undefined || this.showing) {
      return 'unavailable';
    }
    this.showing = true;
    try {
      await event.prompt();
      const { outcome } = await event.userChoice;
      if (outcome === 'accepted') {
        this.installedState.set(true);
      }
      return outcome;
    } catch {
      // The browser would not show it (such as a prompt it had already shown).
      return 'unavailable';
    } finally {
      this.showing = false;
      // Unless the browser has offered a new prompt meanwhile.
      if (this.promptEvent() === event) {
        this.promptEvent.set(undefined);
      }
    }
  }
}
