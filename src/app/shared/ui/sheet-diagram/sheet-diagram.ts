import { Component, computed, input } from '@angular/core';
import { CutBadge } from '../cut-badge/cut-badge';
import { Hatch } from '../hatch/hatch';
import { Icon } from '../icon/icon';

/**
 * A rectangle on a sheet: `x` and `length` run along the sheet's Length, `y` and `width` across
 * it, from the corner where both start. Any unit, the same as the sheet's.
 */
export interface SheetDiagramRectangle {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly width: number;
}

/** What a `<wt-sheet-diagram>` draws on the sheet, besides its Trim. */
export type SheetDiagramPiece = SheetDiagramRectangle &
  (
    | {
        readonly kind: 'part';
        /** The short name the text next to the diagram gives the Part, such as `A`. */
        readonly key: string;
        /** Turned a quarter turn: marked with an icon next to its key. */
        readonly turned: boolean;
        readonly name?: string;
        /** Its measurements as the text shows them. */
        readonly label: string;
      }
    | {
        readonly kind: 'offcut';
        /** Its measurements as the text shows them, under the word for an Offcut (`offcutTerm`). */
        readonly label: string;
      }
    | { readonly kind: 'waste' }
  );

/**
 * A Cut of the Cut Sequence, numbered on the diagram. Any unit, the same as the sheet's.
 * `line` is where its line runs: from the top of the sheet for an `along` Cut, from the start of
 * the Length for an `across` one. `start` is where the saw enters, counted along the line.
 */
export interface SheetDiagramCut {
  /** Its place in the Cut Sequence, counted from 1. */
  readonly number: number;
  readonly direction: 'along' | 'across';
  readonly line: number;
  readonly start: number;
}

/** Where a piece sits, as percentages of the sheet, in each orientation of the diagram. */
interface Placement {
  /** The Length runs across the page. */
  readonly across: {
    readonly x: string;
    readonly y: string;
    readonly l: string;
    readonly w: string;
  };
  /** The Length runs down the page: the across drawing turned a quarter turn clockwise. */
  readonly down: { readonly x: string; readonly y: string; readonly l: string; readonly w: string };
}

const PERCENT = 100;

/** The Trim is taken from both ends of the Length and both edges of the Width. */
const TRIMMED_EDGES_EACH_WAY = 2;

function percent(part: number, whole: number): string {
  return `${(part * PERCENT) / whole}%`;
}

/**
 * A sheet drawn to scale with its Parts, Offcuts, Waste and Trim (design system: SheetDiagram).
 * Its Length runs across the page when the diagram is at least 37.5rem wide, and down it below
 * that. Parts show their key, a `rotate-cw` icon when turned, their name and their measurements.
 * Their text shrinks with the piece and never spills out of it (down to the bare letter, then
 * nothing), and on a long, thin piece it runs along the longer side as drawn. The Trim is the hatched frame around the
 * usable area, and the Kerf shows as the dark gaps between pieces. The caption says which way the
 * grain runs, with an arrow that follows the orientation.
 *
 * The diagram is a picture of text shown next to it, so it is hidden from assistive technology
 * and must never carry information that text lacks. Colour is never the only difference between
 * kinds: each has its own pattern and outline.
 *
 * ```html
 * <wt-sheet-diagram [length]="2440" [width]="1220" [trim]="10" [pieces]="pieces"
 *   offcutTerm="Offcut" grainCaption="Grain runs along the Length" />
 * ```
 */
@Component({
  selector: 'wt-sheet-diagram',
  imports: [CutBadge, Hatch, Icon],
  templateUrl: './sheet-diagram.html',
  styleUrl: './sheet-diagram.css',
  host: { 'aria-hidden': 'true' },
})
export class SheetDiagram {
  /** The sheet's Length, along its grain. */
  readonly length = input.required<number>();

  /** The sheet's Width, across its grain. */
  readonly width = input.required<number>();

  /** Taken from every edge; none by default. */
  readonly trim = input(0);

  readonly pieces = input.required<readonly SheetDiagramPiece[]>();

  /** The Cuts to number, in Cut Sequence order; none by default. */
  readonly cuts = input<readonly SheetDiagramCut[]>([]);

  /** The word for an Offcut, in the current language, shown on an Offcut large enough for it. */
  readonly offcutTerm = input.required<string>();

  /** Says which way the grain runs, in the current language. */
  readonly grainCaption = input.required<string>();

  protected readonly view = computed(() => {
    const length = this.length();
    const width = this.width();
    const trim = this.trim();
    const place = ({ x, y, length: l, width: w }: SheetDiagramRectangle): Placement => ({
      across: {
        x: percent(x, length),
        y: percent(y, width),
        l: percent(l, length),
        w: percent(w, width),
      },
      down: {
        x: percent(width - y - w, width),
        y: percent(x, length),
        l: percent(w, width),
        w: percent(l, length),
      },
    });
    return {
      across: `${length} / ${width}`,
      down: `${width} / ${length}`,
      usable:
        trim > 0
          ? place({
              x: trim,
              y: trim,
              length: length - TRIMMED_EDGES_EACH_WAY * trim,
              width: width - TRIMMED_EDGES_EACH_WAY * trim,
            })
          : undefined,
      cuts: this.cuts().map((cut) => ({
        cut,
        // The point where the saw enters, placed as the corner of an empty rectangle.
        placement: place(
          cut.direction === 'along'
            ? { x: cut.start, y: cut.line, length: 0, width: 0 }
            : { x: cut.line, y: cut.start, length: 0, width: 0 },
        ),
      })),
      pieces: this.pieces().map((piece) => ({ piece, placement: place(piece) })),
    };
  });
}
