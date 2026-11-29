import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

/** What an illustration spec checks: the host it rendered into and its drawing. */
export interface RenderedIllustration {
  readonly root: HTMLElement;
  readonly svg: SVGSVGElement | null;
}

/** Renders a Tool's illustration (the component its `loadIllustration` loads) on its own. */
export async function renderIllustration(
  illustration: Type<unknown>,
): Promise<RenderedIllustration> {
  const fixture = TestBed.createComponent(illustration);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { root, svg: root.querySelector('svg') };
}

/**
 * The drawing's elements that set their own colour (a `fill`, `stroke` or
 * `style` attribute) instead of taking it from a token in the component's CSS,
 * so would not follow the theme.
 */
export function hardCodedColours(svg: SVGSVGElement): string[] {
  return [svg, ...svg.querySelectorAll('*')].flatMap((element) =>
    ['fill', 'stroke', 'style']
      .filter((name) => element.hasAttribute(name))
      .map((name) => `<${element.tagName} ${name}="${element.getAttribute(name)}">`),
  );
}
