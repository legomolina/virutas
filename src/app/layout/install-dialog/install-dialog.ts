import {
  afterNextRender,
  Component,
  inject,
  Injector,
  model,
  output,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { InstallStore } from '../../core/install/install-store';
import { ToastStore } from '../../core/toast/toast-store';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { Icon } from '../../shared/ui/icon/icon';

/**
 * The "Install Virutas" dialog (design system: InstallDialog, ADR 0009), opened
 * on demand from the site header: bind `[(open)]`. Under a one-line benefit it
 * shows the Install method for this browser (`InstallStore.method`): the
 * browser's prompt behind an Install button when the browser offers one, or
 * else the numbered steps for this browser, or that it cannot install apps,
 * closed with a Done button.
 *
 * Accepted, the prompt closes the dialog, confirms it in a toast and emits
 * `installed`. Dismissed, the dialog stays open and, as the prompt cannot be
 * shown twice, shows the browser-menu steps, with focus on its heading, until
 * the browser offers the prompt again.
 */
@Component({
  selector: 'wt-install-dialog',
  imports: [Button, Dialog, Icon, TranslocoPipe],
  templateUrl: './install-dialog.html',
  styleUrl: './install-dialog.css',
})
export class InstallDialog {
  protected readonly installStore = inject(InstallStore);

  private readonly toasts = inject(ToastStore);

  private readonly injector = inject(Injector);

  private readonly dialog = viewChild.required(Dialog);

  /** Whether the dialog is open. */
  readonly open = model(false);

  /** Emits once the woodworker accepts the browser's prompt, after the dialog is told to close. */
  readonly installed = output();

  protected async installNow(): Promise<void> {
    const outcome = await this.installStore.prompt();
    if (outcome === 'accepted') {
      this.toasts.show({
        variant: 'success',
        title: { key: 'install.installed.title' },
        description: { key: 'install.installed.description' },
      });
      this.open.set(false);
      this.installed.emit();
    } else {
      // The Install button that had focus is gone: read the dialog on from its heading.
      afterNextRender(
        {
          read: () => {
            this.dialog().focusHeading();
          },
        },
        { injector: this.injector },
      );
    }
  }
}
