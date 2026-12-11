import type { ElementRef } from '@angular/core';
import {
  afterRenderEffect,
  Component,
  computed,
  input,
  linkedSignal,
  model,
  output,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { CuttingType } from '../../../../core/settings/cut-optimizer-defaults.calc';
import { Button } from '../../../../shared/ui/button/button';
import { Dialog } from '../../../../shared/ui/dialog/dialog';
import { TextArea } from '../../../../shared/ui/text-area/text-area';

/**
 * The Import dialog of the Cut List: the woodworker pastes cells from a spreadsheet, or CSV text,
 * into its field and presses Import, which emits the text for the page to import. When the Cut
 * List has entries, it says how many Parts an import replaces and its Import is `danger`: that is
 * the confirmation. Focus starts in the field and goes back to the opener when it closes.
 */
@Component({
  selector: 'wt-import-cut-list-dialog',
  imports: [TranslocoPipe, Button, Dialog, TextArea],
  templateUrl: './import-cut-list-dialog.html',
  styleUrl: './import-cut-list-dialog.css',
})
export class ImportCutListDialog {
  private readonly field = viewChild.required(TextArea);

  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');

  /** Whether the dialog is open. Closing it any way but an import changes nothing. */
  readonly open = model(false);

  /** The Cutting Type of the Job, whose columns the hint and the error name. */
  readonly cuttingType = input.required<CuttingType>();

  /** How many entries of the Cut List an import replaces. */
  readonly replacedEntryCount = input.required<number>();

  /** The woodworker pressed Import with this text in the field. */
  readonly importRequested = output<string>();

  /** What is in the field: empty each time the dialog opens or closes. */
  protected readonly text = linkedSignal({ source: this.open, computation: () => '' });

  /**
   * Whether the text was found unreadable, set by `showUnreadable()` and kept until the next
   * Import (never checked on every keystroke); cleared when the dialog opens or closes.
   */
  protected readonly unreadable = linkedSignal({ source: this.open, computation: () => false });

  /** Whether the field holds nothing to import. */
  protected readonly empty = computed(() => this.text().trim() === '');

  protected readonly sheet = computed(() => this.cuttingType() === 'sheet');

  constructor() {
    // The read phase runs after the dialog opened (its write phase), so this wins over its own
    // initial focus.
    afterRenderEffect({
      read: () => {
        if (this.open()) {
          this.field().focus();
        }
      },
    });
  }

  /** Opens the device's file picker. */
  protected chooseFile(): void {
    this.fileInput().nativeElement.click();
  }

  /**
   * Puts the text of the chosen file in the field, in place of what it held. A file that is not
   * UTF-8 text leaves the field as it was and shows its error.
   */
  protected async fileChosen(picker: HTMLInputElement): Promise<void> {
    const file = picker.files?.[0];
    // Cleared so choosing the same file again still fires `change`.
    picker.value = '';
    if (!file) {
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      this.unreadable.set(false);
      // The decoder drops a leading byte order mark.
      this.text.set(content);
      this.field().focus();
    } catch {
      this.showUnreadable();
    }
  }

  /**
   * Shows that the text could not be read as a Cut List: the field shows why and takes focus,
   * with the text kept so it can be fixed.
   */
  showUnreadable(): void {
    this.unreadable.set(true);
    this.field().focus();
  }
}
