import type { ElementRef } from '@angular/core';
import { afterRenderEffect, Component, computed, input, model, viewChildren } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

/** One choice of a `<wt-segmented-control>`. */
export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

/**
 * A small set of mutually exclusive choices shown side by side (design
 * system: Segmented control), such as the Unit System. It is a group of
 * native radio buttons, so arrow keys move between choices, labelled by
 * `label` and described by `hint`. `name` groups the radio buttons and
 * derives the ids of the label and hint, so it must be unique on the page.
 *
 * The checked radio button always shows `value`: a choice the page puts back
 * (to confirm it first, say) is unchecked again.
 *
 * ```html
 * <wt-segmented-control name="unit-system" label="Unit System" [options]="unitSystems" [(value)]="unitSystem" />
 * ```
 */
@Component({
  selector: 'wt-segmented-control',
  templateUrl: './segmented-control.html',
  styleUrl: './segmented-control.css',
})
export class SegmentedControl<T extends string> implements FormValueControl<T> {
  private readonly radios = viewChildren<ElementRef<HTMLInputElement>>('radio');

  readonly name = input.required<string>();

  readonly label = input.required<string>();

  /** Extra guidance under the choices, announced with the group. */
  readonly hint = input<string>();

  readonly options = input.required<readonly SegmentedOption<T>[]>();

  /** The chosen option's value. */
  readonly value = model.required<T>();

  protected readonly labelId = computed(() => `${this.name()}-label`);

  protected readonly hintId = computed(() => `${this.name()}-hint`);

  constructor() {
    // A click checks its radio button before `value` changes, and a binding to `checked` is not
    // written again when `value` comes back to what it was, so the radio buttons are set here.
    afterRenderEffect({
      write: () => {
        const value = this.value();
        for (const { nativeElement } of this.radios()) {
          nativeElement.checked = nativeElement.value === value;
        }
      },
    });
  }
}
