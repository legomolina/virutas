import type { ElementRef } from '@angular/core';
import { Component, computed, input, model, viewChild } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

/**
 * A labelled multi-line text field (design system: TextArea), with the Field's anatomy: a
 * visible label, an optional hint, and an error that replaces the hint and describes the field
 * in its place. Its lines never wrap, so pasted rows stay rows and the box scrolls sideways; it is
 * the full width of its container, 8 rows tall and resizable vertically only. `name` is the
 * textarea's id and derives the hint's and the error's, so it must be unique on the page.
 *
 * ```html
 * <wt-text-area name="cells" label="Cells" hint="…" [error]="error()" [(value)]="cells" />
 * ```
 */
@Component({
  selector: 'wt-text-area',
  templateUrl: './text-area.html',
  styleUrl: './text-area.css',
  host: {
    '[attr.invalid]': "error() ? '' : null",
  },
})
export class TextArea implements FormValueControl<string> {
  private readonly textarea = viewChild.required<ElementRef<HTMLTextAreaElement>>('textarea');

  readonly name = input.required<string>();

  readonly label = input.required<string>();

  /** Extra guidance under the textarea, announced with it while there is no error. */
  readonly hint = input<string>();

  /**
   * What is wrong with the value; unset when it is fine. Marks the textarea invalid, shows in
   * place of the hint, and is announced once, when it appears, as an alert.
   */
  readonly error = input<string>();

  /** What the textarea holds. */
  readonly value = model('');

  protected readonly hintId = computed(() => `${this.name()}-hint`);

  protected readonly errorId = computed(() => `${this.name()}-error`);

  /** The id of the error, or else of the hint; `null` when neither shows. */
  protected readonly describedBy = computed(() => {
    if (this.error()) {
      return this.errorId();
    }
    return this.hint() ? this.hintId() : null;
  });

  /**
   * Moves focus to the textarea, such as when a dialog opens on it or its error appears after an
   * action elsewhere.
   */
  focus(): void {
    this.textarea().nativeElement.focus();
  }
}
