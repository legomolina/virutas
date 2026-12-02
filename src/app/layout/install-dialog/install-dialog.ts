import type { ElementRef } from '@angular/core';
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

let nextId = 0;

/**
 * The "Install Virutas" dialog (design system: InstallDialog, ADR 0009), opened
 * on demand from the site header: bind `[(open)]`. Under a one-line benefit it
 * shows one Install method: the browser's prompt behind an Install button when
 * the browser offers one, or else that this browser cannot install apps.
 *
 * Accepted, it closes, confirms it in a toast and emits `installed`. Dismissed,
 * it stays open and, as the prompt cannot be shown twice, says this browser
 * cannot install apps until the browser offers the prompt again.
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

  private readonly cannotInstall = viewChild<ElementRef<HTMLElement>>('cannotInstall');

  protected readonly cannotInstallId = `wt-install-dialog-${String(nextId++)}-cannot-install`;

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
      // The Install button that had focus is gone: give it to the text that replaced it.
      afterNextRender(
        {
          read: () => {
            this.cannotInstall()?.nativeElement.focus();
          },
        },
        { injector: this.injector },
      );
    }
  }
}
