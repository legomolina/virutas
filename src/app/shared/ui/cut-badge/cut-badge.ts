import { Component, input } from '@angular/core';

/**
 * The number of a Cut on a `<wt-sheet-diagram>`: a solid ink circle with the number in it, in the
 * order of the Cut Sequence (design system: CutBadge). It is a picture of text shown elsewhere, so
 * the diagram that holds it is hidden from assistive technology.
 *
 * ```html
 * <wt-cut-badge [number]="3" />
 * ```
 */
@Component({
  selector: 'wt-cut-badge',
  templateUrl: './cut-badge.html',
  styleUrl: './cut-badge.css',
})
export class CutBadge {
  /** The Cut's place in the Cut Sequence, counted from 1. */
  readonly number = input.required<number>();
}
