import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { expectNoAxeViolations } from '../../../../testing/expect-no-axe-violations';
import { Icon } from '../icon/icon';
import { NavLink } from './nav-link';

@Component({ selector: 'wt-blank', template: '' })
class Blank {}

@Component({
  selector: 'wt-host',
  imports: [Icon, NavLink, RouterLink, RouterLinkActive],
  template: `
    <nav aria-label="Tools">
      <a wt-nav-link routerLink="/cut-optimizer" routerLinkActive ariaCurrentWhenActive="page">
        <wt-icon name="menu" />
        Cut Optimizer
      </a>
      <a wt-nav-link routerLink="/unit-converter" routerLinkActive ariaCurrentWhenActive="page">
        Unit Converter
      </a>
    </nav>
  `,
})
class Host {}

async function render(
  url: string,
): Promise<{ fixture: ComponentFixture<Host>; root: HTMLElement }> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'cut-optimizer', component: Blank },
        { path: 'unit-converter', component: Blank },
      ]),
    ],
  });
  const fixture = TestBed.createComponent(Host);
  await TestBed.inject(Router).navigateByUrl(url);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

/** The links as `[text, href, aria-current]` triples. */
function links(root: HTMLElement): [string, string | null, string | null][] {
  return [...root.querySelectorAll('a')].map((link) => [
    link.textContent.trim(),
    link.getAttribute('href'),
    link.getAttribute('aria-current'),
  ]);
}

describe('NavLink', () => {
  it('shows the content it is given, icon included', async () => {
    const { root } = await render('/unit-converter');

    const [first] = root.querySelectorAll('a');
    expect(first.textContent.trim()).toBe('Cut Optimizer');
    expect(first.querySelectorAll('wt-icon svg')).toHaveLength(1);
  });

  // NavLink only styles its host: the current page is marked by `routerLinkActive`
  // (`ariaCurrentWhenActive="page"`), the attribute its styles key off. These two
  // tests pin that contract.
  it("marks only the current page's link as the current page", async () => {
    const { root } = await render('/cut-optimizer');

    expect(links(root)).toEqual([
      ['Cut Optimizer', '/cut-optimizer', 'page'],
      ['Unit Converter', '/unit-converter', null],
    ]);
  });

  it('moves the current page mark when the user moves to another page', async () => {
    const { fixture, root } = await render('/cut-optimizer');

    root.querySelectorAll('a')[1].click();
    await fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/unit-converter');
    expect(links(root)).toEqual([
      ['Cut Optimizer', '/cut-optimizer', null],
      ['Unit Converter', '/unit-converter', 'page'],
    ]);
  });

  it('has no axe violations', async () => {
    const { root } = await render('/cut-optimizer');

    await expectNoAxeViolations(root);
  });

  describe('as a button', () => {
    @Component({
      selector: 'wt-button-host',
      imports: [Icon, NavLink],
      template: `
        <nav aria-label="Site">
          <button wt-nav-link type="button" aria-haspopup="dialog" (click)="opened = opened + 1">
            <wt-icon name="menu" />
            Install
          </button>
        </nav>
      `,
    })
    class ButtonHost {
      opened = 0;
    }

    function renderButton(): { fixture: ComponentFixture<ButtonHost>; button: HTMLButtonElement } {
      const fixture = TestBed.createComponent(ButtonHost);
      fixture.detectChanges();
      const button = (fixture.nativeElement as HTMLElement).querySelector('button');
      if (!button) throw new Error('no button rendered');
      return { fixture, button };
    }

    it('shows the content it is given, icon included', () => {
      const { button } = renderButton();

      expect(button.textContent.trim()).toBe('Install');
      expect(button.querySelectorAll('wt-icon svg')).toHaveLength(1);
    });

    it('looks like the links: no native button border or background, a pointer cursor', () => {
      const { button } = renderButton();
      const style = getComputedStyle(button);

      expect(style.borderTopWidth).toBe('0px');
      expect(style.cursor).toBe('pointer');
      expect(style.minBlockSize).toBe('44px');
      expect(style.textAlign).toBe('start');
    });

    it('acts when clicked', () => {
      const { fixture, button } = renderButton();

      button.click();

      expect(fixture.componentInstance.opened).toBe(1);
    });

    it('is named by its text and announces that it opens a dialog', () => {
      const { fixture } = renderButton();
      const root = fixture.nativeElement as HTMLElement;

      const button = root.querySelector('button[aria-haspopup="dialog"]');
      expect(button?.textContent.trim()).toBe('Install');
      expect(button?.getAttribute('aria-label')).toBeNull();
      expect(root.querySelector('nav')?.getAttribute('aria-label')).toBe('Site');
    });

    it('can be operated with the keyboard: a native, enabled, focusable button', () => {
      const { fixture, button } = renderButton();
      fixture.nativeElement.ownerDocument.body.append(fixture.nativeElement);

      button.focus();

      expect(button.tagName).toBe('BUTTON');
      expect(button.type).toBe('button');
      expect(button.disabled).toBe(false);
      expect(button.tabIndex).toBe(0);
      expect(button.ownerDocument.activeElement).toBe(button);
    });

    it('has no axe violations', async () => {
      const { fixture } = renderButton();

      await expectNoAxeViolations(fixture.nativeElement as HTMLElement);
    });
  });

  // jsdom does not match `:active` on an element, so the pressed state is checked
  // on the component's own stylesheet: the rules whose selector mentions `:active`.
  describe('pressed state', () => {
    function pressedRules(): CSSStyleRule[] {
      return [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules])
        .filter(
          (rule): rule is CSSStyleRule =>
            rule instanceof CSSStyleRule && rule.selectorText.includes(':active'),
        );
    }

    it('sinks the link into the sunken fill with a strong inset edge', async () => {
      await render('/cut-optimizer');

      const [rule] = pressedRules();

      expect(pressedRules()).toHaveLength(1);
      expect(rule.style.getPropertyValue('background-color')).toBe('var(--surface-sunken)');
      expect(rule.style.getPropertyValue('box-shadow')).toBe('inset 0 0 0 1px var(--line-strong)');
    });

    it('leaves the current page link looking current while pressed', async () => {
      await render('/cut-optimizer');

      const [rule] = pressedRules();

      expect(rule.selectorText).toContain(':not([aria-current="page"])');
    });
  });
});
