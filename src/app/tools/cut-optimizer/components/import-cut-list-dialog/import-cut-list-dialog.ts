import {
  afterRenderEffect,
  Component,
  computed,
  inject,
  linkedSignal,
  model,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ToastStore } from '../../../../core/toast/toast-store';
import { Button } from '../../../../shared/ui/button/button';
import { Dialog } from '../../../../shared/ui/dialog/dialog';
import { TextArea } from '../../../../shared/ui/text-area/text-area';
import { CutOptimizerStore } from '../../cut-optimizer.store';

/**
 * The Import dialog of the Cut List: the woodworker pastes cells from a spreadsheet, or CSV text,
 * into its field and presses Import to replace the Cut List of the Job with them. When the Cut List
 * has entries, it says how many Parts it replaces and its Import is `danger`: that is the
 * confirmation. Unreadable text stays in the field, which shows why; an import closes it and says
 * so in a toast. Focus starts in the field and goes back to the opener when it closes.
 */
@Component({
  selector: 'wt-import-cut-list-dialog',
  imports: [TranslocoPipe, Button, Dialog, TextArea],
  templateUrl: './import-cut-list-dialog.html',
  styleUrl: './import-cut-list-dialog.css',
})
export class ImportCutListDialog {
  private readonly job = inject(CutOptimizerStore);
  private readonly toasts = inject(ToastStore);

  private readonly field = viewChild.required(TextArea);

  /** Whether the dialog is open. Closing it any way but Import changes nothing. */
  readonly open = model(false);

  /** What is in the field: empty each time the dialog opens or closes. */
  protected readonly text = linkedSignal({ source: this.open, computation: () => '' });

  /** Whether the last Import found the text unreadable; cleared when the dialog opens or closes. */
  protected readonly unreadable = linkedSignal({ source: this.open, computation: () => false });

  protected readonly sheet = computed(() => this.job.cuttingType() === 'sheet');

  /** How many entries of the Cut List an import replaces. */
  protected readonly replaced = this.job.cutListEntries;

  /** Whether the field holds nothing to import. */
  protected readonly empty = computed(() => this.text().trim() === '');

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

  /**
   * Import: replaces the Cut List with the text read, closes the dialog and says how many Parts
   * came in. Unreadable text keeps the dialog open, with the field marked and focused.
   */
  protected import(): void {
    const result = this.job.importCutList(this.text());
    if (result.state === 'unreadable') {
      this.unreadable.set(true);
      this.field().focus();
      return;
    }
    this.open.set(false);
    this.toasts.show({
      key: 'cut-list-import',
      variant: 'success',
      title: { key: 'cutListImport.title' },
      description: {
        key: result.withErrors
          ? 'cutListImport.descriptionWithErrors'
          : 'cutListImport.description',
        params: { n: result.entries },
      },
    });
  }
}
