import { Component, input } from '@angular/core';
import { Hatch } from '../hatch/hatch';
import { Icon } from '../icon/icon';

/** The label of each kind of piece of a `<wt-sheet-diagram>`, in the current language. */
export interface SheetDiagramLegendLabels {
  readonly part: string;
  readonly turned: string;
  readonly trim: string;
  readonly offcut: string;
  readonly waste: string;
}

/**
 * Explains the patterns of `<wt-sheet-diagram>`: a swatch of each kind of piece with its label
 * (design system: SheetDiagram legend). Like the diagrams, it is hidden from assistive technology,
 * since the text of each layout says everything the diagrams show.
 *
 * ```html
 * <wt-sheet-diagram-legend [labels]="labels" />
 * ```
 */
@Component({
  selector: 'wt-sheet-diagram-legend',
  imports: [Hatch, Icon],
  templateUrl: './sheet-diagram-legend.html',
  styleUrl: './sheet-diagram-legend.css',
  host: { 'aria-hidden': 'true' },
})
export class SheetDiagramLegend {
  readonly labels = input.required<SheetDiagramLegendLabels>();
}
