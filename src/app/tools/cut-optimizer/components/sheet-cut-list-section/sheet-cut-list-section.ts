import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { UnitSystem } from '../../../../shared/measurement/unit-system';
import { Button } from '../../../../shared/ui/button/button';
import { Checkbox } from '../../../../shared/ui/checkbox/checkbox';
import { Icon } from '../../../../shared/ui/icon/icon';
import { TextField } from '../../../../shared/ui/text-field/text-field';
import type {
  SheetCutListEntryTexts,
  TypedSheetCutListEntry,
} from '../../sheet-cut-list-entry.calc';
import { emptySheetCutListEntry, readSheetCutListEntry } from '../../sheet-cut-list-entry.calc';
import { entryAfterRemoving, isBlank } from '../../typed-entry.calc';

/** The id of the name input of the Part `id`, its first field, unique on the page. */
function nameFieldId(id: number): string {
  return `part-${id}-name`;
}

/**
 * The Cut List section of a Sheet job: one entry per Part, each with an optional name, a Length, a
 * Width, a quantity and whether it Follows Grain, which the woodworker adds, edits and removes.
 * Each value that cannot be used shows a message on its own field.
 */
@Component({
  selector: 'wt-sheet-cut-list-section',
  imports: [TranslocoPipe, TextField, Checkbox, Button, Icon],
  templateUrl: './sheet-cut-list-section.html',
  styleUrl: './sheet-cut-list-section.css',
})
export class SheetCutListSection {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private readonly addButton = viewChild.required('addButton', {
    read: ElementRef<HTMLButtonElement>,
  });

  readonly entries = model.required<readonly TypedSheetCutListEntry[]>();

  /** The preferred Unit System, which bare numbers are read in. */
  readonly unitSystem = input.required<UnitSystem>();

  /** The woodworker pressed Import; the page opens the Import dialog. */
  readonly importRequested = output();

  /** The woodworker pressed Export; the page downloads the Cut List. */
  readonly exported = output();

  /** Whether any entry is not blank: Export has something to write. */
  protected readonly hasEntries = computed(() => this.entries().some((entry) => !isBlank(entry)));

  /** Each entry with the ids of its fields and what is wrong with its values. */
  protected readonly readings = computed(() =>
    this.entries().map((entry) => ({
      entry,
      nameId: nameFieldId(entry.id),
      lengthId: `part-${entry.id}-length`,
      widthId: `part-${entry.id}-width`,
      quantityId: `part-${entry.id}-quantity`,
      errors: readSheetCutListEntry(entry, this.unitSystem()).errors,
    })),
  );

  protected update(id: number, change: Partial<SheetCutListEntryTexts>): void {
    this.entries.update((entries) =>
      entries.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)),
    );
  }

  /** Adds an empty entry at the end and moves focus to its name. */
  protected add(): void {
    const added = emptySheetCutListEntry(this.entries());
    this.entries.update((entries) => [...entries, added]);
    this.focusAfterRender(`#${nameFieldId(added.id)}`);
  }

  /**
   * Removes an entry and moves focus to the name of the entry that takes its place, or of the one
   * before it when it was the last, or to "Add Part" when none is left.
   */
  protected remove(id: number): void {
    const next = entryAfterRemoving(this.entries(), id);
    this.entries.update((entries) => entries.filter((entry) => entry.id !== id));
    this.focusAfterRender(next === undefined ? this.addButton() : `#${nameFieldId(next.id)}`);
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
