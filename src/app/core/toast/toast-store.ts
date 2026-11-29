import { Service, signal } from '@angular/core';
import type { ToastAction, ToastText, ToastVariant } from '../../shared/ui/toast/toast';
import type { ChosenToastAction, OpenToast } from '../../shared/ui/toaster/toaster';

/** Something to do about a toast, with what runs when it is chosen. */
export interface ToastStoreAction extends ToastAction {
  /** Runs when the action is chosen, before its toast closes. */
  readonly run?: () => void;
}

/** What to show in a toast. */
export interface NewToast {
  readonly title: ToastText;
  readonly description?: ToastText;
  /** At most two. The last is the main one; with two, the first is secondary. */
  readonly actions?:
    readonly [] | readonly [ToastStoreAction] | readonly [ToastStoreAction, ToastStoreAction];
  /** `info` when not set. */
  readonly variant?: ToastVariant;
  /** A toast with the same `key` as an open one replaces it instead of stacking another. */
  readonly key?: string;
}

/** A toast that is open, with the id that dismisses it. */
export interface ShownToast extends NewToast, OpenToast {
  readonly id: number;
  readonly actions?: NewToast['actions'];
}

/**
 * The toasts open in the app, oldest first, for the shell's `<wt-toaster>`.
 * Anything can `show` a toast; it stays until it is dismissed or one of its
 * actions is chosen, which runs the action's `run` and then closes it.
 */
@Service()
export class ToastStore {
  private readonly state = signal<readonly ShownToast[]>([]);

  private nextId = 1;

  /** The open toasts, oldest first. */
  readonly toasts = this.state.asReadonly();

  /**
   * Opens `toast` after the others. With the same `key` as an open toast, it
   * takes that toast's place and id instead, so the toast on screen is updated
   * in place (it keeps focus and does not open again).
   *
   * @returns the id that dismisses it.
   */
  show(toast: NewToast): number {
    const replaced = this.state().find((open) => toast.key !== undefined && open.key === toast.key);
    if (replaced) {
      const shown: ShownToast = { ...toast, id: replaced.id };
      this.state.update((toasts) => toasts.map((open) => (open === replaced ? shown : open)));
      return shown.id;
    }
    const shown: ShownToast = { ...toast, id: this.nextId++ };
    this.state.update((toasts) => [...toasts, shown]);
    return shown.id;
  }

  /** Closes the toast with this id, if it is open. */
  dismiss(id: number): void {
    this.state.update((toasts) => toasts.filter((toast) => toast.id !== id));
  }

  /** Runs an action chosen in an open toast, then closes that toast. */
  choose({ id, action }: ChosenToastAction): void {
    const toast = this.state().find((open) => open.id === id);
    const own = toast?.actions?.find((candidate) => candidate === action);
    if (!own) {
      return;
    }
    own.run?.();
    this.dismiss(id);
  }
}
