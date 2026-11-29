import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import type { ToolEntry } from '../../core/tool-registry/tool-entry';
import { TOOL_REGISTRY } from '../../core/tool-registry/tool-registry';
import { expectNoAxeViolations } from '../../../testing/expect-no-axe-violations';
import { otherTool, testTool } from '../../../testing/test-tool/test-tool';
import { translocoTesting } from '../../../testing/transloco-testing';
import { SiteHeader } from './site-header';

@Component({ selector: 'wt-blank', template: '' })
class Blank {}

interface SlowPage {
  readonly loaded: Promise<typeof Blank>;
  readonly load: () => void;
}

/** Holds back the `/slow` page until `load()`, like a lazy-loaded chunk on a slow connection. */
function holdBackSlowPage(): SlowPage {
  let resolve: (page: typeof Blank) => void = () => undefined;
  const loaded = new Promise<typeof Blank>((resolveLoaded) => {
    resolve = resolveLoaded;
  });
  return {
    loaded,
    load: (): void => {
      resolve(Blank);
    },
  };
}

function setUp(tools: readonly ToolEntry[] = [testTool(), otherTool()]): {
  fixture: ComponentFixture<SiteHeader>;
  root: HTMLElement;
  slowPage: SlowPage;
} {
  const page = holdBackSlowPage();
  TestBed.configureTestingModule({
    imports: [translocoTesting()],
    providers: [
      provideRouter([
        { path: 'slow', loadComponent: async (): Promise<typeof Blank> => page.loaded },
        { path: '**', component: Blank },
      ]),
      { provide: TOOL_REGISTRY, useValue: tools },
    ],
  });
  const fixture = TestBed.createComponent(SiteHeader);
  return { fixture, root: fixture.nativeElement as HTMLElement, slowPage: page };
}

async function render(
  url = '/',
  tools?: readonly ToolEntry[],
): Promise<{ fixture: ComponentFixture<SiteHeader>; root: HTMLElement; slowPage: SlowPage }> {
  const rendered = setUp(tools);
  await TestBed.inject(Router).navigateByUrl(url);
  await rendered.fixture.whenStable();
  return rendered;
}

/** Lets a navigation that has just started run until it waits on `/slow`, then updates the view. */
async function settle(fixture: ComponentFixture<SiteHeader>): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve);
  });
  fixture.detectChanges();
}

/** The links in `container` as `[text, href, aria-current]` triples. */
function links(container: Element | null): [string, string | null, string | null][] {
  return [...(container?.querySelectorAll('a') ?? [])].map((link) => [
    link.textContent.trim(),
    link.getAttribute('href'),
    link.getAttribute('aria-current'),
  ]);
}

function menuButton(root: HTMLElement): HTMLButtonElement {
  const button = [...root.querySelectorAll('button')].find(
    (candidate) => candidate.textContent.trim() === 'Menu',
  );
  if (!button) {
    throw new Error('No Menu button rendered.');
  }
  return button;
}

function menu(root: HTMLElement): HTMLElement {
  const target = root.querySelector<HTMLElement>(
    `#${menuButton(root).getAttribute('popovertarget') ?? 'missing'}`,
  );
  if (!target) {
    throw new Error("The Menu button's popover target is missing.");
  }
  return target;
}

function toolsButton(root: HTMLElement): HTMLButtonElement {
  const button = [...root.querySelectorAll('header button')].find(
    (candidate) => candidate.textContent.trim() === 'Tools',
  );
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error('No Tools button rendered.');
  }
  return button;
}

function toolsList(root: HTMLElement): HTMLElement {
  const target = root.querySelector<HTMLElement>(
    `#${toolsButton(root).getAttribute('aria-controls') ?? 'missing'}`,
  );
  if (!target) {
    throw new Error("The Tools button's controlled list is missing.");
  }
  return target;
}

function toolLink(list: HTMLElement, name: string): HTMLAnchorElement {
  const link = [...list.querySelectorAll('a')].find(
    (candidate) => candidate.textContent.trim() === name,
  );
  if (!link) {
    throw new Error(`No link to ${name} in the Tools list.`);
  }
  return link;
}

/** What the browser fires on the Menu popover when it opens or closes. */
function popoverToggleEvent(newState: 'open' | 'closed'): Event {
  return Object.assign(new Event('toggle'), {
    oldState: newState === 'open' ? 'closed' : 'open',
    newState,
  });
}

/**
 * Gives the Menu the part of the Popover API jsdom lacks: `showPopover()`,
 * `hidePopover()`, `:popover-open` and the `toggle` events the browser fires.
 */
function fakePopover(element: HTMLElement): void {
  let open = false;
  const matches = element.matches.bind(element);
  Object.assign(element, {
    matches: (selectors: string): boolean =>
      selectors === ':popover-open' ? open : matches(selectors),
    showPopover: (): void => {
      open = true;
      element.dispatchEvent(popoverToggleEvent('open'));
    },
    hidePopover: (): void => {
      open = false;
      element.dispatchEvent(popoverToggleEvent('closed'));
    },
  });
}

/** Renders `url` with the Tools dropdown open. */
async function renderWithToolsOpen(
  url = '/',
): Promise<{ fixture: ComponentFixture<SiteHeader>; root: HTMLElement }> {
  const { fixture, root } = await render(url);
  fakePopover(toolsList(root));
  toolsList(root).showPopover();
  await fixture.whenStable();
  return { fixture, root };
}

describe('SiteHeader', () => {
  it('links the brand to the home page', async () => {
    const { root } = await render('/test-tool');

    expect(links(root.querySelector('header')).slice(0, 1)).toEqual([['Virutas', '/', null]]);
  });

  it('shows the brand mark before the name, as decoration the link name leaves out', async () => {
    const { root } = await render('/test-tool');

    const brand = root.querySelector('header a');
    const mark = brand?.firstElementChild;
    expect(mark?.tagName).toBe('IMG');
    expect(mark?.getAttribute('src')).toBe('favicon.svg');
    expect(mark?.getAttribute('alt')).toBe('');
  });

  it('has a Tools navigation with a link to each Tool, marking the current one', async () => {
    const { root } = await render('/test-tool');

    const nav = root.querySelector('header nav');
    expect(nav?.getAttribute('aria-label')).toBe('Tools');
    expect(links(nav)).toEqual([
      ['Test Tool', '/test-tool', 'page'],
      ['Other Tool', '/other-tool', null],
    ]);
  });

  it('has no Tools navigation while no Tool is registered', async () => {
    const { root } = await render('/', []);

    expect(root.querySelectorAll('nav')).toHaveLength(0);
    expect(links(menu(root))).toEqual([
      ['Settings', '/settings', null],
      ['GitHub', 'https://github.com/legomolina/virutas', null],
    ]);
  });

  it('links to the settings, marked while on the settings page', async () => {
    const { root } = await render('/settings');

    const settings = links(root.querySelector('header')).filter(([text]) => text === 'Settings');
    expect(settings).toEqual([['Settings', '/settings', 'page']]);
  });

  it('links to the GitHub repository in a new tab, after the settings link, with the icon', async () => {
    const { root } = await render('/');

    const link = [...root.querySelectorAll('header .end a')].at(-1);
    expect(link?.textContent.trim()).toBe('GitHub');
    expect(link?.getAttribute('href')).toBe('https://github.com/legomolina/virutas');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.getAttribute('aria-label')).toBe('GitHub (opens in a new tab)');
    expect(link?.querySelector('wt-icon svg')).not.toBeNull();
    expect(link?.previousElementSibling?.getAttribute('href')).toBe('/settings');
  });

  it('announces in Spanish that the GitHub link opens in a new tab', async () => {
    const { fixture, root } = await render('/');
    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    const link = [...root.querySelectorAll('header .end a')].at(-1);
    expect(link?.getAttribute('aria-label')).toBe('GitHub (se abre en una pestaña nueva)');
  });

  it('has the GitHub link last in the Menu, after the settings and without an icon', async () => {
    const { root } = await render('/');

    const link = [...menu(root).querySelectorAll('a')].at(-1);
    expect(link?.textContent.trim()).toBe('GitHub');
    expect(link?.getAttribute('href')).toBe('https://github.com/legomolina/virutas');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.getAttribute('aria-label')).toBe('GitHub (opens in a new tab)');
    expect(link?.querySelector('wt-icon')).toBeNull();
    expect(link?.previousElementSibling?.getAttribute('href')).toBe('/settings');
  });

  it('has a Menu button that controls a popover with the Tools and the settings', async () => {
    const { root } = await render('/other-tool');

    expect(menu(root).getAttribute('popover')).toBe('auto');
    expect(menu(root).querySelector('nav')?.getAttribute('aria-label')).toBe('Tools');
    expect(links(menu(root))).toEqual([
      ['Test Tool', '/test-tool', null],
      ['Other Tool', '/other-tool', 'page'],
      ['Settings', '/settings', null],
      ['GitHub', 'https://github.com/legomolina/virutas', null],
    ]);
  });

  // jsdom has no Popover API: opening, Escape and closing when focus moves past
  // the Menu are covered by e2e/shell.spec.ts. This checks the state the button
  // announces.
  it('announces whether the Menu is open', async () => {
    const { fixture, root } = await render();
    expect(menuButton(root).getAttribute('aria-expanded')).toBe('false');

    menu(root).dispatchEvent(popoverToggleEvent('open'));
    await fixture.whenStable();
    expect(menuButton(root).getAttribute('aria-expanded')).toBe('true');

    menu(root).dispatchEvent(popoverToggleEvent('closed'));
    await fixture.whenStable();
    expect(menuButton(root).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes the Menu as soon as a navigation starts, such as following one of its links', async () => {
    const { fixture, root, slowPage } = await render('/');
    fakePopover(menu(root));
    menu(root).showPopover();
    await fixture.whenStable();
    expect(menuButton(root).getAttribute('aria-expanded')).toBe('true');

    const navigation = TestBed.inject(Router).navigateByUrl('/slow');
    await settle(fixture);

    expect(menuButton(root).getAttribute('aria-expanded')).toBe('false');
    slowPage.load();
    await navigation;
  });

  it('keeps a Menu opened while the page is still loading open once it has loaded', async () => {
    const { fixture, root, slowPage } = setUp();
    const firstNavigation = TestBed.inject(Router).navigateByUrl('/slow');
    await settle(fixture);
    fakePopover(menu(root));
    menu(root).showPopover();
    await settle(fixture);

    slowPage.load();
    await firstNavigation;
    await fixture.whenStable();

    expect(menuButton(root).getAttribute('aria-expanded')).toBe('true');
  });

  it('has a Tools dropdown: a button that discloses a popover list of links to each Tool', async () => {
    const { root } = await render('/other-tool');

    const button = toolsButton(root);
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('popovertarget')).toBe(button.getAttribute('aria-controls'));
    expect(button.querySelector('wt-icon svg')).not.toBeNull();
    expect(button.closest('nav')?.getAttribute('aria-label')).toBe('Tools');

    const list = toolsList(root);
    expect(list.getAttribute('popover')).toBe('auto');
    expect(links(list)).toEqual([
      ['Test Tool', '/test-tool', null],
      ['Other Tool', '/other-tool', 'page'],
    ]);
  });

  it('builds the Tools dropdown as plain links, not as an ARIA menu', async () => {
    const { root } = await render('/test-tool');

    expect(toolsButton(root).getAttribute('aria-haspopup')).toBeNull();
    expect(toolsList(root).querySelectorAll('[role]')).toHaveLength(0);
    expect(toolsList(root).getAttribute('role')).toBeNull();
  });

  it('has no Tools dropdown while no Tool is registered', async () => {
    const { root } = await render('/', []);

    const buttons = [...root.querySelectorAll('button')].map((button) => button.textContent.trim());
    expect(buttons).toEqual(['Menu']);
  });

  it("marks the Tools button active on a Tool's page, and only there", async () => {
    const onTool = await render('/test-tool');
    expect(toolsButton(onTool.root).hasAttribute('data-active')).toBe(true);

    await TestBed.inject(Router).navigateByUrl('/settings');
    await onTool.fixture.whenStable();

    expect(toolsButton(onTool.root).hasAttribute('data-active')).toBe(false);
  });

  it('reads "Herramientas" on the Tools button in Spanish', async () => {
    const { fixture, root } = await render('/');
    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(
      [...root.querySelectorAll('header button')].map((button) => button.textContent.trim()),
    ).toContain('Herramientas');
  });

  // jsdom has no Popover API: the button opening the list and light dismiss are
  // covered by e2e/shell.spec.ts. These check the state the button announces and
  // the closing the header does itself.
  it('announces whether the Tools dropdown is open', async () => {
    const { fixture, root } = await render();
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('false');

    toolsList(root).dispatchEvent(popoverToggleEvent('open'));
    await fixture.whenStable();
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('true');

    toolsList(root).dispatchEvent(popoverToggleEvent('closed'));
    await fixture.whenStable();
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes the Tools dropdown on Escape and gives focus back to its button', async () => {
    const { fixture, root } = await renderWithToolsOpen('/');
    // jsdom's stylesheet hides a popover it cannot open, so the link cannot take focus first.
    const link = toolLink(toolsList(root), 'Other Tool');
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).not.toBe(toolsButton(root));

    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toolsButton(root));
  });

  it('closes the Tools dropdown when a Tool is chosen', async () => {
    const { fixture, root } = await renderWithToolsOpen('/');
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('true');

    toolLink(toolsList(root), 'Other Tool').click();
    await fixture.whenStable();

    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('false');
    expect(TestBed.inject(Router).url).toBe('/other-tool');
  });

  it('closes the Tools dropdown when the current Tool is chosen again', async () => {
    const { fixture, root } = await renderWithToolsOpen('/test-tool');
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('true');

    toolLink(toolsList(root), 'Test Tool').click();
    await fixture.whenStable();

    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes the Tools dropdown when focus moves on past it, but not back to its button', async () => {
    const { fixture, root } = await renderWithToolsOpen('/');
    const list = toolsList(root);

    list.dispatchEvent(new FocusEvent('focusout', { relatedTarget: toolsButton(root) }));
    await fixture.whenStable();
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('true');

    toolsButton(root).dispatchEvent(
      new FocusEvent('focusout', { relatedTarget: toolLink(list, 'Other Tool') }),
    );
    await fixture.whenStable();
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('true');

    list.dispatchEvent(
      new FocusEvent('focusout', { relatedTarget: root.querySelector('a[href="/settings"]') }),
    );
    await fixture.whenStable();
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes the Tools dropdown when focus moves back past its button, as with Shift+Tab', async () => {
    const { fixture, root } = await renderWithToolsOpen('/');
    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('true');

    toolsButton(root).dispatchEvent(
      new FocusEvent('focusout', { relatedTarget: root.querySelector('header a[href="/"]') }),
    );
    await fixture.whenStable();

    expect(toolsButton(root).getAttribute('aria-expanded')).toBe('false');
  });

  it('has no axe violations', async () => {
    const { root } = await render('/test-tool');

    await expectNoAxeViolations(root);
  });
});
