import { Component, input, model } from '@angular/core';
import type { FormCheckboxControl } from '@angular/forms/signals';

/** Numbers the checkboxes on the page, so each hint has an id of its own. */
let nextHintId = 0;

/**
 * An on/off choice (design system: Checkbox): a native checkbox with its visible
 * label beside it, so it is named by that label, toggles with Space (the
 * browser's own behaviour, covered by the Cut Optimizer e2e), and the
 * whole label is a target at least `control-height` tall. Write the label as
 * what checking it does, in sentence case. An optional `hint` under it
 * describes it.
 *
 * ```html
 * <wt-checkbox label="Show every Stock" [(checked)]="everyStock" />
 * ```
 */
@Component({
  selector: 'wt-checkbox',
  templateUrl: './checkbox.html',
  styleUrl: './checkbox.css',
})
export class Checkbox implements FormCheckboxControl {
  readonly label = input.required<string>();

  /** Extra guidance under the label, announced with the checkbox. */
  readonly hint = input<string>();

  readonly checked = model(false);

  protected readonly hintId = `wt-checkbox-hint-${++nextHintId}`;
}
