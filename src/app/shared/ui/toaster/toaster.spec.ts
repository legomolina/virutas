import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { expectNoAxeViolations } from '../../../../testing/expect-no-axe-violations';
import { translocoTesting } from '../../../../testing/transloco-testing';
import type { ToastAction } from '../toast/toast';
import { Toaster } from './toaster';
import type { ChosenToastAction, OpenToast } from './toaster';

const RESET: ToastAction = { label: { key: 'settings.reset.button' } };
const CANCEL: ToastAction = { label: { key: 'confirm.cancel' } };

const RESET_TOAST: OpenToast = {
  id: 1,
  title: { key: 'settings.reset.confirmHeading' },
  description: { key: 'settings.reset.confirmMessage' },
  actions: [CANCEL, RESET],
};

const NOT_FOUND_TOAST: OpenToast = {
  id: 2,
  title: { key: 'notFound.title' },
  description: { key: 'notFound.explanation' },
  variant: 'error',
};

const SAVED_TOAST: OpenToast = {
  id: 3,
  title: { key: 'settings.reset.heading' },
  variant: 'success',
};

const OFFLINE_TOAST: OpenToast = {
  id: 4,
  title: { key: 'shell.privacy' },
  variant: 'warning',
};

@Component({
  selector: 'wt-host',
  imports: [Toaster],
  template: `
    <button type="button">Elsewhere</button>
    <wt-toaster
      [toasts]="toasts()"
      (action)="chosen.push($event); events.push('action')"
      (dismiss)="dismissed.push($event); events.push('dismiss')"
    />
  `,
})
class Host {
  readonly toasts = signal<readonly OpenToast[]>([]);
  readonly chosen: ChosenToastAction[] = [];
  readonly dismissed: number[] = [];
  /** Every output, in the order the toaster emitted them. */
  readonly events: string[] = [];

  /** Removes a toast, as whoever owns the toasts does on dismiss. */
  remove(id: number): void {
    this.toasts.update((toasts) => toasts.filter((toast) => toast.id !== id));
  }
}

/**
 * A stand-in for the browser's ResizeObserver, which jsdom lacks: `resize()`
 * reports a new height for everything observed.
 */
class FakeResizeObserver {
  static readonly instances: FakeResizeObserver[] = [];
  private readonly callback: ResizeObserverCallback;
  readonly observed = new Set<Element>();

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.add(target);
  }

  unobserve(target: Element): void {
    this.observed.delete(target);
  }

  disconnect(): void {
    this.observed.clear();
  }

  resize(blockSize: number): void {
    const entries = [...this.observed].map(
      (target) => ({ target, contentRect: { height: blockSize } }) as ResizeObserverEntry,
    );
    this.callback(entries, this);
  }
}

async function render(
  toasts: readonly OpenToast[] = [],
): Promise<{ fixture: ComponentFixture<Host>; root: HTMLElement }> {
  TestBed.configureTestingModule({ imports: [translocoTesting()] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.toasts.set(toasts);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

function region(root: HTMLElement): HTMLElement {
  const match = root.querySelector<HTMLElement>('wt-toaster section');
  if (!match) {
    throw new Error('No region rendered.');
  }
  return match;
}

function liveRegion(root: HTMLElement, politeness: 'polite' | 'assertive'): HTMLElement {
  const match = region(root).querySelector<HTMLElement>(`[aria-live="${politeness}"]`);
  if (!match) {
    throw new Error(`No ${politeness} live region.`);
  }
  return match;
}

/** What a live region announces, one entry per toast, its paragraphs joined by a space. */
function announced(root: HTMLElement, politeness: 'polite' | 'assertive'): string[] {
  return [...liveRegion(root, politeness).children].map((child) =>
    [...child.querySelectorAll('p')].map((p) => p.textContent.trim()).join(' '),
  );
}

/** The titles of the toasts on screen, in order. */
function shownTitles(root: HTMLElement): string[] {
  return [...region(root).querySelectorAll('ol > li > wt-toast')].map(
    (toast) => toast.querySelector('p')?.textContent.trim() ?? '',
  );
}

function button(root: HTMLElement, name: string, index = 0): HTMLButtonElement {
  const matches = [...region(root).querySelectorAll('button')].filter(
    (candidate) => (candidate.getAttribute('aria-label') ?? candidate.textContent.trim()) === name,
  );
  const match = matches.at(index);
  if (!match) {
    throw new Error(`No button named "${name}" at ${String(index)}.`);
  }
  return match;
}

describe('Toaster', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is a region labelled Notifications, even when empty', async () => {
    const { root } = await render();

    expect(region(root).getAttribute('aria-label')).toBe('Notifications');
    expect(region(root).querySelectorAll('li')).toHaveLength(0);
  });

  it('labels its region in the active language', async () => {
    const { fixture, root } = await render();

    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(region(root).getAttribute('aria-label')).toBe('Notificaciones');
  });

  it('holds a polite and an assertive live region, both empty, when it has no toasts', async () => {
    const { root } = await render();

    expect(announced(root, 'polite')).toEqual([]);
    expect(announced(root, 'assertive')).toEqual([]);
  });

  it('shows the toasts in one list, in the order they arrived, whatever their variant', async () => {
    const { root } = await render([RESET_TOAST, NOT_FOUND_TOAST, SAVED_TOAST]);

    expect(shownTitles(root)).toEqual([
      'Reset all settings?',
      'Page not found',
      'Saved in this browser',
    ]);
  });

  it('reflects each toast variant, info when it has none', async () => {
    const { root } = await render([RESET_TOAST, NOT_FOUND_TOAST]);

    const variants = [...region(root).querySelectorAll('wt-toast')].map((toast) =>
      toast.getAttribute('variant'),
    );
    expect(variants).toEqual(['info', 'error']);
  });

  it('announces an error assertively, with its title and description', async () => {
    const { root } = await render([NOT_FOUND_TOAST]);

    expect(announced(root, 'assertive')).toEqual([
      'Page not found There is no page at this address.',
    ]);
    expect(announced(root, 'polite')).toEqual([]);
  });

  it('announces every other variant politely, in order', async () => {
    const { root } = await render([RESET_TOAST, NOT_FOUND_TOAST, SAVED_TOAST, OFFLINE_TOAST]);

    expect(announced(root, 'polite')).toEqual([
      'Reset all settings? Every Setting goes back to its default and nothing stays saved. This cannot be undone.',
      'Saved in this browser',
      'Runs entirely in your browser. Nothing you type is sent anywhere.',
    ]);
    expect(announced(root, 'assertive')).toEqual([
      'Page not found There is no page at this address.',
    ]);
  });

  it('announces a toast that opens after the live regions are in the page', async () => {
    const { fixture, root } = await render();
    const polite = liveRegion(root, 'polite');
    const assertive = liveRegion(root, 'assertive');

    fixture.componentInstance.toasts.set([SAVED_TOAST, NOT_FOUND_TOAST]);
    await fixture.whenStable();

    expect(liveRegion(root, 'polite')).toBe(polite);
    expect(liveRegion(root, 'assertive')).toBe(assertive);
    expect(announced(root, 'polite')).toEqual(['Saved in this browser']);
    expect(announced(root, 'assertive')).toEqual([
      'Page not found There is no page at this address.',
    ]);
  });

  it('keeps its announcements out of the list of toasts', async () => {
    const { root } = await render([RESET_TOAST]);

    expect(liveRegion(root, 'polite').closest('ol')).toBeNull();
    expect(region(root).querySelector('ol [aria-live]')).toBeNull();
  });

  it('emits the id of a toast whose close button is pressed', async () => {
    const { fixture, root } = await render([RESET_TOAST, NOT_FOUND_TOAST]);

    button(root, 'Close', 1).click();
    await fixture.whenStable();

    expect(fixture.componentInstance.dismissed).toEqual([2]);
    expect(fixture.componentInstance.chosen).toEqual([]);
  });

  it('emits the action chosen with its toast id, then closes the toast', async () => {
    const { fixture, root } = await render([NOT_FOUND_TOAST, RESET_TOAST]);

    button(root, 'Reset all settings').click();
    await fixture.whenStable();

    expect(fixture.componentInstance.chosen).toEqual([{ id: 1, action: RESET }]);
    expect(fixture.componentInstance.dismissed).toEqual([1]);
    expect(fixture.componentInstance.events).toEqual(['action', 'dismiss']);
  });

  it('gives focus to the next toast when the toast that had it closes', async () => {
    const { fixture, root } = await render([RESET_TOAST, NOT_FOUND_TOAST, SAVED_TOAST]);
    const close = button(root, 'Close', 1);
    close.focus();

    close.click();
    fixture.componentInstance.remove(2);
    await fixture.whenStable();

    expect(shownTitles(root)).toEqual(['Reset all settings?', 'Saved in this browser']);
    expect(document.activeElement).toBe(button(root, 'Close', 1));
  });

  it('gives focus to the toast before when the last one closes from an action', async () => {
    const { fixture, root } = await render([NOT_FOUND_TOAST, RESET_TOAST]);
    const reset = button(root, 'Reset all settings');
    reset.focus();

    reset.click();
    fixture.componentInstance.remove(1);
    await fixture.whenStable();

    expect(document.activeElement).toBe(button(root, 'Close', 0));
  });

  it('leaves focus alone when a toast closes while focus is elsewhere', async () => {
    const { fixture, root } = await render([RESET_TOAST, NOT_FOUND_TOAST]);
    const elsewhere = root.querySelector<HTMLButtonElement>(':scope > button');
    button(root, 'Close', 0).click();
    elsewhere?.focus();

    fixture.componentInstance.remove(1);
    await fixture.whenStable();

    expect(document.activeElement).toBe(elsewhere);
  });

  it('leaves focus alone until the closed toast actually leaves', async () => {
    const { fixture, root } = await render([RESET_TOAST, NOT_FOUND_TOAST]);
    const close = button(root, 'Close', 0);
    close.focus();

    close.click();
    await fixture.whenStable();

    expect(document.activeElement).toBe(close);
  });

  describe('with a ResizeObserver', () => {
    beforeEach(() => {
      FakeResizeObserver.instances.length = 0;
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      document.documentElement.style.removeProperty('scroll-padding-block-end');
    });

    function resize(blockSize: number): void {
      for (const observer of FakeResizeObserver.instances) {
        observer.resize(blockSize);
      }
    }

    it('keeps the page from scrolling focus under it, by its own height', async () => {
      await render([RESET_TOAST]);

      resize(180);

      expect(document.documentElement.style.getPropertyValue('scroll-padding-block-end')).toBe(
        '180px',
      );
    });

    it('stops reserving room when it goes away', async () => {
      const { fixture } = await render([RESET_TOAST]);
      resize(180);

      fixture.destroy();

      expect(document.documentElement.style.getPropertyValue('scroll-padding-block-end')).toBe('');
    });
  });

  it('never moves focus when a toast opens', async () => {
    const { fixture, root } = await render();
    const elsewhere = root.querySelector<HTMLButtonElement>(':scope > button');
    elsewhere?.focus();

    fixture.componentInstance.toasts.set([RESET_TOAST, NOT_FOUND_TOAST]);
    await fixture.whenStable();

    expect(shownTitles(root)).toHaveLength(2);
    expect(document.activeElement).toBe(elsewhere);
  });

  it('leaves Escape alone', async () => {
    const { fixture, root } = await render([RESET_TOAST]);
    const close = button(root, 'Close');
    close.focus();

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    close.dispatchEvent(escape);
    await fixture.whenStable();

    expect(escape.defaultPrevented).toBe(false);
    expect(fixture.componentInstance.dismissed).toEqual([]);
    expect(document.activeElement).toBe(close);
  });

  it('translates open toasts and their announcements when the language changes', async () => {
    const { fixture, root } = await render([RESET_TOAST, NOT_FOUND_TOAST]);

    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(shownTitles(root)).toEqual(['¿Restablecer todos los ajustes?', 'Página no encontrada']);
    expect(announced(root, 'assertive')).toEqual([
      'Página no encontrada No hay ninguna página en esta dirección.',
    ]);
    expect(announced(root, 'polite')[0]?.startsWith('¿Restablecer todos los ajustes? ')).toBe(true);
    expect(button(root, 'Cancelar').type).toBe('button');
  });

  it('has no axe violations when empty', async () => {
    const { root } = await render();

    await expectNoAxeViolations(root);
  });

  it('has no axe violations with toasts of every variant', async () => {
    const { root } = await render([RESET_TOAST, NOT_FOUND_TOAST, SAVED_TOAST, OFFLINE_TOAST]);

    await expectNoAxeViolations(root);
  });
});
