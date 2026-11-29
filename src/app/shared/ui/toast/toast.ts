import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Icon } from '../icon/icon';
import type { IconName } from '../icon/icon';

/** What a toast is about. Each variant has its own colours and icon. */
export type ToastVariant = 'success' | 'info' | 'warning' | 'error';

/** A translation key with its params, translated while the toast is open so it follows a language change. */
export interface ToastText {
  readonly key: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

/**
 * Something to do about a toast. With `href`, a path inside the app, it
 * navigates there as a router link; otherwise it is a button.
 */
export interface ToastAction {
  readonly label: ToastText;
  readonly href?: string;
}

/** At most two actions. The last is the main one; with two, the first is secondary. */
export type ToastActions =
  readonly [] | readonly [ToastAction] | readonly [ToastAction, ToastAction];

const ICONS: Readonly<Record<ToastVariant, IconName>> = {
  info: 'info',
  success: 'circle-check',
  warning: 'triangle-exclamation-point',
  error: 'octagon-x',
};

let nextId = 0;

/**
 * A short message about something that just happened (design system: Toast),
 * with up to two actions and a close button that is always there. Purely
 * presentational: it emits `action` and `dismiss` and leaves closing it to
 * whoever shows it. Put it in a `<wt-toaster>`, which announces it.
 *
 * Its decorative icon follows `variant`; the title carries the meaning on
 * its own. It never takes focus and does nothing on Escape.
 *
 * ```html
 * <wt-toast [title]="{ key: 'app.update.title' }" [actions]="[reload]" (action)="…" (dismiss)="…" />
 * ```
 */
@Component({
  selector: 'wt-toast',
  imports: [Icon, RouterLink, TranslocoPipe],
  templateUrl: './toast.html',
  styleUrl: './toast.css',
  host: { '[attr.variant]': 'variant()' },
})
export class Toast {
  readonly title = input.required<ToastText>();

  readonly description = input<ToastText>();

  readonly actions = input<ToastActions>([]);

  readonly variant = input<ToastVariant, ToastVariant | undefined>('info', {
    transform: (variant) => variant ?? 'info',
  });

  /** Emits the action that is chosen. */
  readonly action = output<ToastAction>();

  /** Emits when the close button is pressed. */
  readonly dismiss = output();

  protected readonly titleId = `wt-toast-${String(nextId++)}-title`;

  protected readonly icon = computed(() => ICONS[this.variant()]);
}
