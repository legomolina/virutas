import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Toast } from '../toast/toast';
import type { ToastAction, ToastActions, ToastText, ToastVariant } from '../toast/toast';

/** A toast on screen: what it says and does, and the `id` its events carry. */
export interface OpenToast {
  readonly id: number;
  readonly title: ToastText;
  readonly description?: ToastText;
  readonly actions?: ToastActions;
  /** `info` when not set. */
  readonly variant?: ToastVariant;
  /** Lets whoever shows it replace an open toast instead of stacking another; the toaster ignores it. */
  readonly key?: string;
}

/** An action chosen in a toast, with the toast's id. */
export interface ChosenToastAction {
  readonly id: number;
  readonly action: ToastAction;
}

/** A toast closed from inside it, while it had focus: its neighbour gets focus once it is gone. */
interface ClosedWithFocus {
  readonly id: number;
  readonly index: number;
}

/**
 * The region that holds the toasts (design system: Toaster), always in the
 * page, even empty. Purely presentational: it shows `toasts` in one list,
 * oldest first, and emits `action` and `dismiss`; whoever owns the toasts
 * removes them. Choosing an action emits it and then dismisses its toast.
 *
 * Two visually hidden live regions announce each toast's title and
 * description: the assertive one for an `error`, the polite one for the rest.
 * It never takes focus when a toast opens; its buttons are reached with Tab in
 * document order, and Escape does nothing. When the woodworker closes the
 * toast that has focus, focus goes to the next toast (or the one before)
 * instead of being lost.
 *
 * It sticks to the bottom of the viewport within its container, so place it
 * between `<main>` and the footer: scrolled to the end, it rests on the footer.
 * While it is in the page it reserves its height as the page's
 * `scroll-padding-block-end`, so a focused control never scrolls under it.
 *
 * ```html
 * <wt-toaster [toasts]="toasts()" (action)="run($event)" (dismiss)="close($event)" />
 * ```
 */
@Component({
  selector: 'wt-toaster',
  imports: [Toast, TranslocoPipe],
  templateUrl: './toaster.html',
  styleUrl: './toaster.css',
})
export class Toaster {
  private readonly document = inject(DOCUMENT);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private closedWithFocus: ClosedWithFocus | null = null;

  readonly toasts = input.required<readonly OpenToast[]>();

  /** Emits the action chosen in a toast. `dismiss` follows for the same toast. */
  readonly action = output<ChosenToastAction>();

  /** Emits the id of a toast to close: its close button was pressed, or one of its actions chosen. */
  readonly dismiss = output<number>();

  /** What each live region announces: errors assertively, the rest politely. */
  protected readonly liveRegions = computed(() => [
    {
      politeness: 'polite',
      toasts: this.toasts().filter((toast) => toast.variant !== 'error'),
    },
    {
      politeness: 'assertive',
      toasts: this.toasts().filter((toast) => toast.variant === 'error'),
    },
  ]);

  constructor() {
    afterRenderEffect({
      write: () => {
        this.refocusAfterClose(this.toasts());
      },
    });
    this.reserveScrollPadding();
  }

  protected choose(index: number, id: number, action: ToastAction): void {
    this.action.emit({ id, action });
    this.close(index, id);
  }

  protected close(index: number, id: number): void {
    const item = this.items().at(index);
    const active = this.document.activeElement;
    this.closedWithFocus = active !== null && item?.contains(active) ? { id, index } : null;
    this.dismiss.emit(id);
  }

  private items(): HTMLLIElement[] {
    return [...this.host.nativeElement.querySelectorAll<HTMLLIElement>(':scope ol > li')];
  }

  /**
   * Once the toast closed with focus has left the page, and focus went with it,
   * gives focus to the first control of the toast now in its place, or of the
   * one before when it was the last.
   */
  private refocusAfterClose(toasts: readonly OpenToast[]): void {
    const closed = this.closedWithFocus;
    if (closed === null || toasts.some((toast) => toast.id === closed.id)) {
      return;
    }
    this.closedWithFocus = null;
    const active = this.document.activeElement;
    if (active !== null && active !== this.document.body) {
      return;
    }
    const items = this.items();
    items
      .at(Math.min(closed.index, items.length - 1))
      ?.querySelector<HTMLElement>('button, a')
      ?.focus();
  }

  private reserveScrollPadding(): void {
    const root = this.document.documentElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const view = this.document.defaultView;
      if (!view || !('ResizeObserver' in view)) {
        return;
      }
      const observer = new view.ResizeObserver((entries) => {
        for (const entry of entries) {
          root.style.setProperty(
            'scroll-padding-block-end',
            `${String(entry.contentRect.height)}px`,
          );
        }
      });
      observer.observe(this.host.nativeElement);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        root.style.removeProperty('scroll-padding-block-end');
      });
    });
  }
}
