import type { ElementRef } from '@angular/core';
import {
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { showArea } from '../../../../shared/measurement/show-area.calc';
import type { ShowLengthOptions } from '../../../../shared/measurement/show-length.calc';
import { defaultDisplayUnit, showLength } from '../../../../shared/measurement/show-length.calc';
import type { UnitSystem } from '../../../../shared/measurement/unit-system';
import { Button } from '../../../../shared/ui/button/button';
import { Checkbox } from '../../../../shared/ui/checkbox/checkbox';
import { Icon } from '../../../../shared/ui/icon/icon';
import type {
  SheetDiagramCut,
  SheetDiagramPiece,
} from '../../../../shared/ui/sheet-diagram/sheet-diagram';
import { SheetDiagram } from '../../../../shared/ui/sheet-diagram/sheet-diagram';
import { SheetDiagramLegend } from '../../../../shared/ui/sheet-diagram-legend/sheet-diagram-legend';
import { expandGroups } from '../../cutting-plan-view.calc';
import type {
  SheetCutOptimizerInput,
  SheetCuttingPlan,
  SheetLayout,
  SheetStrategyId,
} from '../../sheet-cutting.calc';
import {
  cutSteps,
  groupUnplacedSheetParts,
  largestUsableSize,
  layoutParts,
  layoutWasteArea,
  numberedCuts,
  partKey,
  showPercentage,
  TRIMMED_EDGES_EACH_WAY,
} from '../../sheet-cutting-plan-view.calc';

/** A Stock's layout read as text, every measurement already shown in the preferred Unit System. */
interface LayoutText {
  readonly size: string;
  readonly parts: readonly {
    readonly key: string;
    readonly name?: string;
    readonly size: string;
    readonly count: number;
    /** How many of them are turned. */
    readonly turned: number;
    /** How its size, count and turns read together, one Part or `many`. */
    readonly line: PartLine;
  }[];
  readonly cuts: number;
  /** The Trim taken first, with the Stock and the usable size it leaves; absent when no Trim. */
  readonly trimStep?: { readonly trim: string; readonly from: string; readonly to: string };
  /** The Cut Sequence as steps for the saw, numbered like the diagram. */
  readonly steps: readonly {
    readonly number: number;
    readonly direction: 'along' | 'across';
    readonly fence: string;
    readonly piece: string;
    readonly results: readonly {
      readonly kind: 'piece' | 'part' | 'offcut' | 'waste';
      readonly key?: string;
      readonly name?: string;
      readonly size: string;
    }[];
  }[];
  /** Absent when there is no Trim. */
  readonly trim?: string;
  readonly offcuts: readonly string[];
  readonly waste: string;
  /** What its diagram draws, a picture of this text. */
  readonly diagram: {
    readonly length: number;
    readonly width: number;
    readonly pieces: readonly SheetDiagramPiece[];
    readonly cuts: readonly SheetDiagramCut[];
  };
}

/**
 * A layout as listed: a `group` of identical Stock with its count, or, when every Stock is shown,
 * one `stock` with its place among every Stock in the plan, counted from 1.
 */
type ListedLayout =
  | (LayoutText & { readonly kind: 'group'; readonly count: number })
  | (LayoutText & { readonly kind: 'stock'; readonly position: number });

/** How the line of the Parts of one Cut List entry on a Stock reads. */
type PartLine = 'one' | 'oneTurned' | 'many' | 'manyAllTurned' | 'manyOneTurned' | 'manySomeTurned';

function partLine(count: number, turned: number): PartLine {
  if (count === 1) {
    return turned === 0 ? 'one' : 'oneTurned';
  }
  if (turned === 0) {
    return 'many';
  }
  if (turned === count) {
    return 'manyAllTurned';
  }
  return turned === 1 ? 'manyOneTurned' : 'manySomeTurned';
}

/** The translation key of each Strategy's name. */
const STRATEGY_NAMES: Readonly<Record<SheetStrategyId, string>> = {
  'fewest-stock': 'cutOptimizer.jobSettings.strategy.fewestStock.name',
  'largest-offcut': 'cutOptimizer.jobSettings.strategy.largestOffcut.name',
  'simplest-cutting': 'cutOptimizer.jobSettings.strategy.simplestCutting.name',
};

/**
 * The Sheet Cutting Plan read as text: a summary with the totals (Stock used per size, Waste as an
 * area and a percentage, the Offcuts) and the settings it was built with, the Unplaced Parts with
 * their reason, then the layouts, identical ones grouped with a count until "Show every Stock"
 * expands them. Each layout has a to-scale diagram: a picture of its text, which assistive
 * technology skips. Parts are lettered A, B, C… in Cut List order, the same on the diagram and in
 * the text. Every measurement is shown in the preferred Unit System, with `≈` when rounded.
 */
@Component({
  selector: 'wt-sheet-cutting-plan',
  imports: [Button, Checkbox, Icon, SheetDiagram, SheetDiagramLegend, TranslocoPipe],
  templateUrl: './sheet-cutting-plan.html',
  styleUrl: './sheet-cutting-plan.css',
})
export class SheetCuttingPlanView {
  private readonly document = inject(DOCUMENT);
  private readonly summary = viewChild.required<ElementRef<HTMLElement>>('summary');

  readonly plan = input.required<SheetCuttingPlan>();

  /** What the plan was generated from: its settings and Cut List are shown with it. */
  readonly input = input.required<SheetCutOptimizerInput>();

  readonly unitSystem = input.required<UnitSystem>();

  readonly lengthOptions = input.required<ShowLengthOptions>();

  /** Whether the input changed after the plan was generated, so it must not be cut from. */
  readonly outOfDate = input(false);

  /** Emits when Share is pressed: the page shares the Job as a Job Link. */
  readonly share = output();

  /** Whether each group of identical layouts is expanded into its individual Stock. */
  protected readonly showEveryStock = signal(false);

  protected readonly view = computed(() => {
    const plan = this.plan();
    const generatedFrom = this.input();
    const { settings } = generatedFrom;
    const unitSystem = this.unitSystem();
    const unit = defaultDisplayUnit(unitSystem);
    const options = this.lengthOptions();
    const show = (millimetres: number): string => showLength(millimetres, unit, options).text;
    const size = (lengthMillimetres: number, widthMillimetres: number): string =>
      `${show(lengthMillimetres)} × ${show(widthMillimetres)}`;
    const area = (squareMillimetres: number): string =>
      showArea(squareMillimetres, unitSystem, options).text;

    const describeLayout = (layout: SheetLayout): LayoutText => {
      const offcuts = layout.leftovers.filter((leftover) => leftover.kind === 'offcut');
      return {
        size: size(layout.stockLengthMillimetres, layout.stockWidthMillimetres),
        parts: layoutParts(layout).map((part) => ({
          key: partKey(part.cutListEntryIndex),
          name: part.name,
          size: size(part.lengthMillimetres, part.widthMillimetres),
          count: part.count,
          turned: part.turnedCount,
          line: partLine(part.count, part.turnedCount),
        })),
        cuts: layout.cutSequence.length,
        trimStep:
          settings.trimMillimetres > 0
            ? {
                trim: show(settings.trimMillimetres),
                from: size(layout.stockLengthMillimetres, layout.stockWidthMillimetres),
                to: size(
                  layout.stockLengthMillimetres - TRIMMED_EDGES_EACH_WAY * settings.trimMillimetres,
                  layout.stockWidthMillimetres - TRIMMED_EDGES_EACH_WAY * settings.trimMillimetres,
                ),
              }
            : undefined,
        steps: cutSteps(layout, settings.kerfMillimetres).map((step) => ({
          number: step.number,
          direction: step.direction,
          fence: show(step.fenceMillimetres),
          piece: size(step.piece.lengthMillimetres, step.piece.widthMillimetres),
          results: step.results.map(({ lengthMillimetres, widthMillimetres, ...result }) => ({
            ...result,
            size: size(lengthMillimetres, widthMillimetres),
          })),
        })),
        trim: settings.trimMillimetres > 0 ? show(settings.trimMillimetres) : undefined,
        offcuts: offcuts.map(({ rectangle }) =>
          size(rectangle.lengthMillimetres, rectangle.widthMillimetres),
        ),
        waste: area(layoutWasteArea(layout)),
        diagram: {
          length: layout.stockLengthMillimetres,
          width: layout.stockWidthMillimetres,
          cuts: numberedCuts(layout, settings.kerfMillimetres),
          pieces: [
            ...layout.parts.map(({ rectangle, ...part }): SheetDiagramPiece => ({
              kind: 'part',
              x: rectangle.xMillimetres,
              y: rectangle.yMillimetres,
              length: rectangle.lengthMillimetres,
              width: rectangle.widthMillimetres,
              key: partKey(part.cutListEntryIndex),
              turned: part.turned,
              name: part.name,
              label: size(part.lengthMillimetres, part.widthMillimetres),
            })),
            ...layout.leftovers.map(({ kind, rectangle }): SheetDiagramPiece => {
              const at = {
                x: rectangle.xMillimetres,
                y: rectangle.yMillimetres,
                length: rectangle.lengthMillimetres,
                width: rectangle.widthMillimetres,
              };
              return kind === 'offcut'
                ? { kind, ...at, label: size(at.length, at.width) }
                : { kind, ...at };
            }),
          ],
        },
      };
    };

    const largest = largestUsableSize(generatedFrom);
    return {
      stockTotal: plan.layouts.length,
      stockUsed: plan.totals.stockUsed.map((used) => ({
        count: used.count,
        size: size(used.stockLengthMillimetres, used.stockWidthMillimetres),
      })),
      waste: area(plan.totals.wasteAreaSquareMillimetres),
      wastePercentage: showPercentage(plan.totals.wastePercentage, options.language),
      offcuts: plan.totals.offcuts.map((offcut) =>
        size(offcut.lengthMillimetres, offcut.widthMillimetres),
      ),
      settings: {
        kerf: show(settings.kerfMillimetres),
        trim: show(settings.trimMillimetres),
        minimumOffcut: size(
          settings.minimumOffcutLengthMillimetres,
          settings.minimumOffcutWidthMillimetres,
        ),
      },
      strategy: STRATEGY_NAMES[settings.strategy],
      unplacedCount: plan.unplacedParts.length,
      unplaced: groupUnplacedSheetParts(plan.unplacedParts, generatedFrom).map((group) => ({
        reason: group.reason,
        parts: group.parts.map((part) => ({
          name: part.name,
          count: part.count,
          size: size(part.lengthMillimetres, part.widthMillimetres),
          followsGrain: part.followsGrain,
        })),
      })),
      largest: {
        length: show(largest.lengthMillimetres),
        width: show(largest.widthMillimetres),
        size: size(largest.lengthMillimetres, largest.widthMillimetres),
      },
      trim: settings.trimMillimetres,
      layouts: this.showEveryStock()
        ? expandGroups(plan.groups).map(({ layout, position }): ListedLayout => ({
            kind: 'stock',
            position,
            ...describeLayout(layout),
          }))
        : plan.groups.map(({ layout, count }): ListedLayout => ({
            kind: 'group',
            count,
            ...describeLayout(layout),
          })),
    };
  });

  /** Opens the browser's print dialog; the print styles leave only the Cutting Plan on paper. */
  protected print(): void {
    this.document.defaultView?.print();
  }

  /** Moves focus to the summary, so a keyboard or screen-reader user lands on the result. */
  focusSummary(): void {
    this.summary().nativeElement.focus();
  }
}
