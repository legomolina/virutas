import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expectNoAxeViolations } from '../../../../testing/expect-no-axe-violations';
import { CutBadge } from './cut-badge';

@Component({
  selector: 'wt-host',
  imports: [CutBadge],
  template: `<wt-cut-badge [number]="12" />`,
})
class Host {}

describe('CutBadge', () => {
  it('shows the number of the Cut', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();

    const badge = (fixture.nativeElement as HTMLElement).querySelector('wt-cut-badge');
    expect(badge?.textContent.trim()).toBe('12');
  });

  it('has no accessibility violations', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();

    await expectNoAxeViolations(fixture.nativeElement as HTMLElement);
  });
});
