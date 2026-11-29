import { Icon } from '../../shared/ui/icon/icon';
import { NgOptimizedImage } from '@angular/common';
import type { ElementRef } from '@angular/core';
import { Component, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter } from 'rxjs';
import { TOOL_REGISTRY } from '../../core/tool-registry/tool-registry';
import { NavLink } from '../../shared/ui/nav-link/nav-link';

const GITHUB_URL = 'https://github.com/legomolina/virutas';

/** Hides `popover` when it is open. */
function hide(popover: HTMLElement): void {
  if (popover.matches(':popover-open')) {
    popover.hidePopover();
  }
}

/** Whether `next`, the element focus moves to, is still inside `popover` or is its `invoker`. */
function stillWithin(
  next: EventTarget | null,
  popover: HTMLElement,
  invoker: HTMLElement,
): boolean {
  return next instanceof Node && (popover.contains(next) || invoker === next);
}

/**
 * The top bar on every page: the brand linking home, a link to each Tool and
 * to the settings. On wide screens the Tools are inline; on middling ones they
 * sit in the Tools dropdown, a disclosure; on narrow ones every link moves into
 * the Menu. Both are built on the native Popover API, which handles opening,
 * closing, Escape and light dismiss.
 */
@Component({
  selector: 'wt-site-header',
  imports: [Icon, NavLink, NgOptimizedImage, RouterLink, RouterLinkActive, TranslocoPipe],
  templateUrl: './site-header.html',
  styleUrl: './site-header.css',
})
export class SiteHeader {
  protected readonly tools = inject(TOOL_REGISTRY);

  protected readonly githubUrl = GITHUB_URL;

  /**
   * Whether the Menu popover is open, to swap the button's icon and announce it
   * (`aria-expanded`): browsers do not all expose a popover invoker's state yet.
   */
  protected readonly menuOpen = signal(false);

  private readonly menu = viewChild.required<ElementRef<HTMLElement>>('menu');

  private readonly menuButton = viewChild.required<ElementRef<HTMLElement>>('menuButton');

  /** Whether the Tools dropdown is open, to turn its chevron and announce it (`aria-expanded`). */
  protected readonly toolsOpen = signal(false);

  // Optional: there is no Tools dropdown while no Tool is registered.
  private readonly toolsList = viewChild<ElementRef<HTMLElement>>('toolsList');

  private readonly toolsButton = viewChild<ElementRef<HTMLElement>>('toolsButton');

  constructor() {
    // A link in the Menu changes the page without reloading it: close the Menu as the
    // navigation starts. Not when it ends: the first navigation, which starts at bootstrap,
    // can end after the Menu was opened (a slow lazy-loaded page) and would close it.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.closeMenu();
      });
  }

  /** Close the Menu when focus moves on past it, so it never covers what has focus (WCAG 2.4.11). */
  protected focusLeft(event: FocusEvent): void {
    if (
      !stillWithin(event.relatedTarget, this.menu().nativeElement, this.menuButton().nativeElement)
    ) {
      this.closeMenu();
    }
  }

  protected menuToggled(event: ToggleEvent): void {
    this.menuOpen.set(event.newState === 'open');
  }

  /**
   * Close the Tools dropdown when focus leaves it or its button for anywhere
   * else (Tab past the list, Shift+Tab back from the button), so it never
   * covers what has focus (WCAG 2.4.11).
   */
  protected toolsFocusLeft(event: FocusEvent): void {
    const list = this.toolsList()?.nativeElement;
    const button = this.toolsButton()?.nativeElement;
    if (list && button && !stillWithin(event.relatedTarget, list, button)) {
      this.closeTools();
    }
  }

  protected toolsToggled(event: ToggleEvent): void {
    this.toolsOpen.set(event.newState === 'open');
  }

  /** Close the Tools dropdown, as when a Tool is chosen (even the current one, which starts no navigation). */
  protected closeTools(): void {
    const list = this.toolsList()?.nativeElement;
    if (list) {
      hide(list);
    }
  }

  /**
   * Close the Tools dropdown on Escape and give focus back to its button. The
   * browser does this too; doing it here as well makes sure focus goes back.
   */
  protected escapeTools(): void {
    this.closeTools();
    this.toolsButton()?.nativeElement.focus();
  }

  private closeMenu(): void {
    hide(this.menu().nativeElement);
  }
}
