import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { UnitSystem } from '../../../../shared/measurement/unit-system';
import { Button } from '../../../../shared/ui/button/button';
import { TextField } from '../../../../shared/ui/text-field/text-field';
import type { SheetStockEntryTexts, TypedSheetStockEntry } from '../../sheet-stock-entry.calc';
import { emptySheetStockEntry, readSheetStockEntry } from '../../sheet-stock-entry.calc';
import { entryAfterRemoving } from '../../typed-entry.calc';

/** The id of the Length input of the Stock entry `id`, unique on the page. */
function lengthFieldId(id: number): string {
  return `stock-${id}-length`;
}

/**
 * The Stock section of a Sheet job: one entry per Stock, each with a Length, a Width and an
 * optional quantity, which the woodworker adds, edits and removes. Each value that cannot be used
 * shows a message on its own field.
 */
@Component({
  selector: 'wt-sheet-stock-section',
  imports: [TranslocoPipe, TextField, Button],
  templateUrl: './sheet-stock-section.html',
  styleUrl: './sheet-stock-section.css',
})
export class SheetStockSection {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private readonly addButton = viewChild.required('addButton', {
    read: ElementRef<HTMLButtonElement>,
  });

  readonly entries = model.required<readonly TypedSheetStockEntry[]>();

  /** The preferred Unit System, which bare numbers are read in. */
  readonly unitSystem = input.required<UnitSystem>();

  /** Each entry with the ids of its fields and what is wrong with its values. */
  protected readonly readings = computed(() =>
    this.entries().map((entry) => ({
      entry,
      lengthId: lengthFieldId(entry.id),
      widthId: `stock-${entry.id}-width`,
      quantityId: `stock-${entry.id}-quantity`,
      errors: readSheetStockEntry(entry, this.unitSystem()).errors,
    })),
  );

  protected update(id: number, change: Partial<SheetStockEntryTexts>): void {
    this.entries.update((entries) =>
      entries.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)),
    );
  }

  /** Adds an empty entry at the end and moves focus to its Length. */
  protected add(): void {
    const added = emptySheetStockEntry(this.entries());
    this.entries.update((entries) => [...entries, added]);
    this.focusAfterRender(`#${lengthFieldId(added.id)}`);
  }

  /**
   * Removes an entry and moves focus to the Length of the entry that takes its place, or of the
   * one before it when it was the last, or to "Add Stock" when none is left.
   */
  protected remove(id: number): void {
    const next = entryAfterRemoving(this.entries(), id);
    this.entries.update((entries) => entries.filter((entry) => entry.id !== id));
    this.focusAfterRender(next === undefined ? this.addButton() : `#${lengthFieldId(next.id)}`);
  }

  /** Focuses `target`, or the element inside this section it selects, once the view is updated. */
  private focusAfterRender(target: string | ElementRef<HTMLElement>): void {
    afterNextRender(
      () => {
        const element =
          typeof target === 'string'
            ? this.host.nativeElement.querySelector<HTMLElement>(target)
            : target.nativeElement;
        element?.focus();
      },
      { injector: this.injector },
    );
  }
}
