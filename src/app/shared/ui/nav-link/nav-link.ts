import { Component } from '@angular/core';

/**
 * A navigation link (design system: AppHeader's `wt-nav-link`), at least 44px
 * tall. The current page's link carries `aria-current="page"` (set it with
 * `routerLinkActive` and `ariaCurrentWhenActive="page"`) and is marked three
 * ways, never by colour alone: `tape-soft` fill, bolder weight and an `ink` bar.
 *
 * It can also sit on a `<button>` (an action such as opening a dialog, not a
 * page), which looks and behaves like the link form.
 */
@Component({
  selector: 'a[wt-nav-link], button[wt-nav-link]',
  templateUrl: './nav-link.html',
  styleUrl: './nav-link.css',
})
export class NavLink {}
