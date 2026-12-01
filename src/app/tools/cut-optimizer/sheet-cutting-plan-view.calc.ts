/** How the Sheet Cutting Plan is read as text: pure, no Angular, in millimetres and square millimetres. */

import type { Language } from '../../shared/measurement/show-length.calc';
import { formatDecimal, roundToSteps } from '../../shared/measurement/show-length.calc';
import type { SheetCutOptimizerInput, SheetLayout, UnplacedSheetPart } from './sheet-cutting.calc';

const LETTERS = 26;

const FIRST_LETTER = 'A'.codePointAt(0)!;

/**
 * The key of the Parts of a Cut List entry, given its position from 0: A to Z, then AA, AB… as
 * spreadsheet columns, so the diagram and the text name a Part the same short way.
 */
export function partKey(cutListEntryIndex: number): string {
  let key = '';
  for (let rest = cutListEntryIndex + 1; rest > 0; rest = Math.floor((rest - 1) / LETTERS)) {
    key = String.fromCodePoint(FIRST_LETTER + ((rest - 1) % LETTERS)) + key;
  }
  return key;
}

/** The Parts of one Cut List entry on a Stock. */
export interface LayoutPart {
  readonly cutListEntryIndex: number;
  readonly name?: string;
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
  readonly count: number;
  /** How many of them are turned a quarter turn. */
  readonly turnedCount: number;
}

/** The Parts on a Stock, those of each Cut List entry counted once, in Cut List order. */
export function layoutParts(layout: SheetLayout): LayoutPart[] {
  const parts = new Map<number, LayoutPart>();
  for (const { rectangle: _rectangle, turned, ...part } of layout.parts) {
    const counted = parts.get(part.cutListEntryIndex);
    parts.set(part.cutListEntryIndex, {
      ...part,
      count: (counted?.count ?? 0) + 1,
      turnedCount: (counted?.turnedCount ?? 0) + Number(turned),
    });
  }
  return [...parts.values()].sort((a, b) => a.cutListEntryIndex - b.cutListEntryIndex);
}

const HALF = 0.5;

/** A Cut as the diagram numbers it, in millimetres: see `SheetDiagramCut`. */
export interface NumberedCut {
  /** Its place in the Cut Sequence, counted from 1. */
  readonly number: number;
  readonly direction: 'along' | 'across';
  /** The middle of its Kerf: its distance from the top (`along`) or from the start of the Length. */
  readonly line: number;
  /** Where the saw enters: the start of the piece it divides, along the Cut's line. */
  readonly start: number;
}

/** The Cuts of the Cut Sequence of a Stock, numbered from 1, each on the middle of its Kerf. */
export function numberedCuts(layout: SheetLayout, kerfMillimetres: number): NumberedCut[] {
  return layout.cutSequence.map((cut, index) => {
    const along = cut.direction === 'along';
    return {
      number: index + 1,
      direction: cut.direction,
      line: cut.positionMillimetres + kerfMillimetres * HALF,
      start: along ? cut.piece.xMillimetres : cut.piece.yMillimetres,
    };
  });
}

/** What a Cut leaves: a piece still to cut, a Part, or an Offcut or Waste kept as it is. */
export interface CutResult {
  readonly kind: 'piece' | 'part' | 'offcut' | 'waste';
  /** The key of the Part, as on the diagram. */
  readonly key?: string;
  readonly name?: string;
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
}

/** One step of the Cut Sequence, read for someone at the saw, in millimetres. */
export interface CutStep {
  /** The number of the Cut on the diagram, counted from 1. */
  readonly number: number;
  readonly direction: 'along' | 'across';
  /** Where to set the fence: the size of the first piece the Cut leaves. */
  readonly fenceMillimetres: number;
  /** The piece the Cut divides. */
  readonly piece: SheetSize;
  /** The piece before the Cut, then the one after it when the Kerf leaves anything. */
  readonly results: readonly CutResult[];
}

/** Absorbs floating-point noise when comparing measurements in millimetres. */
const EPSILON_MILLIMETRES = 1e-9;

interface Placed {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly width: number;
}

function sameRectangle(
  rectangle: {
    readonly xMillimetres: number;
    readonly yMillimetres: number;
    readonly lengthMillimetres: number;
    readonly widthMillimetres: number;
  },
  piece: Placed,
): boolean {
  return (
    Math.abs(rectangle.xMillimetres - piece.x) < EPSILON_MILLIMETRES &&
    Math.abs(rectangle.yMillimetres - piece.y) < EPSILON_MILLIMETRES &&
    Math.abs(rectangle.lengthMillimetres - piece.length) < EPSILON_MILLIMETRES &&
    Math.abs(rectangle.widthMillimetres - piece.width) < EPSILON_MILLIMETRES
  );
}

function describeResult(layout: SheetLayout, piece: Placed): CutResult {
  const size = { lengthMillimetres: piece.length, widthMillimetres: piece.width };
  const part = layout.parts.find(({ rectangle }) => sameRectangle(rectangle, piece));
  if (part !== undefined) {
    return {
      kind: 'part',
      key: partKey(part.cutListEntryIndex),
      ...(part.name === undefined ? {} : { name: part.name }),
      ...size,
    };
  }
  const leftover = layout.leftovers.find(({ rectangle }) => sameRectangle(rectangle, piece));
  return { kind: leftover?.kind ?? 'piece', ...size };
}

/**
 * The Cut Sequence of a Stock as steps for the saw: for each Cut, where to set the fence, the piece
 * it divides and what it leaves. The numbers are those of `numberedCuts`.
 */
export function cutSteps(layout: SheetLayout, kerfMillimetres: number): CutStep[] {
  return layout.cutSequence.map(({ piece, direction, positionMillimetres }, index) => {
    const along = direction === 'along';
    const start = along ? piece.yMillimetres : piece.xMillimetres;
    const extent = along ? piece.widthMillimetres : piece.lengthMillimetres;
    const first = positionMillimetres - start;
    const rest = extent - first - kerfMillimetres;
    const pieces: Placed[] = [
      {
        x: piece.xMillimetres,
        y: piece.yMillimetres,
        length: along ? piece.lengthMillimetres : first,
        width: along ? first : piece.widthMillimetres,
      },
    ];
    if (rest > EPSILON_MILLIMETRES) {
      const next = positionMillimetres + kerfMillimetres;
      pieces.push({
        x: along ? piece.xMillimetres : next,
        y: along ? next : piece.yMillimetres,
        length: along ? piece.lengthMillimetres : rest,
        width: along ? rest : piece.widthMillimetres,
      });
    }
    return {
      number: index + 1,
      direction,
      fenceMillimetres: first,
      piece: {
        lengthMillimetres: piece.lengthMillimetres,
        widthMillimetres: piece.widthMillimetres,
      },
      results: pieces.map((result) => describeResult(layout, result)),
    };
  });
}

function area(rectangle: {
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
}): number {
  return rectangle.lengthMillimetres * rectangle.widthMillimetres;
}

/** The Waste of one Stock: whatever is neither a Part nor an Offcut (leftover Waste, Trim and Kerf). */
export function layoutWasteArea(layout: SheetLayout): number {
  const kept = [
    ...layout.parts.map((part) => part.rectangle),
    ...layout.leftovers
      .filter((leftover) => leftover.kind === 'offcut')
      .map((leftover) => leftover.rectangle),
  ];
  return kept.reduce(
    (waste, rectangle) => waste - area(rectangle),
    layout.stockLengthMillimetres * layout.stockWidthMillimetres,
  );
}

/** Trim is taken from both ends of the Length and from both edges of the Width. */
export const TRIMMED_EDGES_EACH_WAY = 2;

export interface SheetSize {
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
}

/**
 * The longest Length and the widest Width any Stock entry leaves for Parts once trimmed, each
 * on its own: no Part longer or wider than this fits any Stock.
 */
export function largestUsableSize(input: SheetCutOptimizerInput): SheetSize {
  const trim = TRIMMED_EDGES_EACH_WAY * input.settings.trimMillimetres;
  const usable = (sizes: readonly number[]): number => Math.max(0, Math.max(...sizes) - trim);
  return {
    lengthMillimetres: usable(input.stock.map((entry) => entry.lengthMillimetres)),
    widthMillimetres: usable(input.stock.map((entry) => entry.widthMillimetres)),
  };
}

/**
 * Why a Part was left out, as the woodworker is told, measured against the largest usable size
 * (`largestUsableSize`):
 * - a Part free to turn: `too-big` when it is beyond that size either way it lies, else `no-fit`
 *   (each side fits some Stock, but no one Stock holds it, even turned);
 * - a Part that Follows Grain: `too-long-grain` or `too-wide-grain` when that side alone is beyond
 *   it, `too-big-grain` when both are, else `no-fit-grain`;
 * - `insufficient-stock` as the engine says.
 */
export type UnplacedSheetReason =
  | 'too-big'
  | 'no-fit'
  | 'too-long-grain'
  | 'too-wide-grain'
  | 'too-big-grain'
  | 'no-fit-grain'
  | 'insufficient-stock';

export interface UnplacedSheetPartCount {
  readonly name?: string;
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
  readonly followsGrain: boolean;
  readonly count: number;
}

/** The Unplaced Parts that share a reason, those of each Cut List entry counted once. */
export interface UnplacedSheetGroup {
  readonly reason: UnplacedSheetReason;
  readonly parts: readonly UnplacedSheetPartCount[];
}

function unplacedReason(
  part: UnplacedSheetPart,
  followsGrain: boolean,
  largest: SheetSize,
): UnplacedSheetReason {
  if (part.reason === 'insufficient-stock') {
    return part.reason;
  }
  const beyond = (length: number, width: number): boolean =>
    length > largest.lengthMillimetres || width > largest.widthMillimetres;
  const { lengthMillimetres: length, widthMillimetres: width } = part;
  if (!followsGrain) {
    return beyond(length, width) && beyond(width, length) ? 'too-big' : 'no-fit';
  }
  const tooLong = length > largest.lengthMillimetres;
  const tooWide = width > largest.widthMillimetres;
  if (tooLong && tooWide) {
    return 'too-big-grain';
  }
  if (tooLong) {
    return 'too-long-grain';
  }
  return tooWide ? 'too-wide-grain' : 'no-fit-grain';
}

/**
 * Groups the Unplaced Parts by the reason the woodworker is told, then counts the Parts of each
 * Cut List entry, each in order of first appearance.
 */
export function groupUnplacedSheetParts(
  unplaced: readonly UnplacedSheetPart[],
  input: SheetCutOptimizerInput,
): UnplacedSheetGroup[] {
  const largest = largestUsableSize(input);
  const groups = new Map<UnplacedSheetReason, Map<number, UnplacedSheetPartCount>>();
  for (const part of unplaced) {
    const { followsGrain } = input.cutList[part.cutListEntryIndex];
    const reason = unplacedReason(part, followsGrain, largest);
    const parts = groups.get(reason) ?? new Map<number, UnplacedSheetPartCount>();
    groups.set(reason, parts);
    const { cutListEntryIndex, reason: _reason, ...shown } = part;
    parts.set(cutListEntryIndex, {
      ...shown,
      followsGrain,
      count: (parts.get(cutListEntryIndex)?.count ?? 0) + 1,
    });
  }
  return [...groups].map(([reason, parts]) => ({ reason, parts: [...parts.values()] }));
}

/** Percentages show one decimal at most, without a trailing zero. */
const PERCENTAGE_STEPS = 10;

const PERCENTAGE_DECIMALS = 1;

/** Shows a percentage with one decimal at most, in the language's decimal separator: `7.7 %`. */
export function showPercentage(percentage: number, language: Language): string {
  const { steps } = roundToSteps(percentage, PERCENTAGE_STEPS);
  return `${formatDecimal(steps, PERCENTAGE_DECIMALS, language)} %`;
}
