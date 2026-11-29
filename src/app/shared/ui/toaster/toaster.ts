import { Component, computed, input, output } from '@angular/core';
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
export interface ToasterAction {
  readonly id: number;
  readonly action: ToastAction;
}

/**
 * The region that holds the toasts (design system: Toaster), always in the
 * page, even empty. Purely presentational: it shows `toasts` in one list,
 * oldest first, and emits `action` and `dismiss`; whoever owns the toasts
 * removes them. Choosing an action emits it and then dismisses its toast.
 *
 * Two visually hidden live regions announce each toast's title and
 * description: the assertive one for an `error`, the polite one for the rest.
 * It never moves focus; its buttons are reached with Tab in document order,
 * and Escape does nothing.
 *
 * It sticks to the bottom of the viewport within its container, so place it
 * between `<main>` and the footer: scrolled to the end, it rests on the footer.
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
  readonly toasts = input.required<readonly OpenToast[]>();

  /** Emits the action chosen in a toast. `dismiss` follows for the same toast. */
  readonly action = output<ToasterAction>();

  /** Emits the id of a toast to close: its close button was pressed, or one of its actions chosen. */
  readonly dismiss = output<number>();

  protected readonly polite = computed(() =>
    this.toasts().filter((toast) => toast.variant !== 'error'),
  );

  protected readonly assertive = computed(() =>
    this.toasts().filter((toast) => toast.variant === 'error'),
  );

  protected choose(id: number, action: ToastAction): void {
    this.action.emit({ id, action });
    this.dismiss.emit(id);
  }
}
