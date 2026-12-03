/**
 * The Sheet engine of the Cut Optimizer: turns Stock with a Length and a Width, a Cut List and job
 * settings into a Cutting Plan made only of guillotine Cuts, each running from edge to edge of the
 * piece it divides (ADR 0007). Pure (no Angular, no DOM); every measurement is in millimetres and
 * every area in square millimetres.
 *
 * Positions on a Stock are measured from the corner where its Length and Width start: `x` along its
 * Length (its grain), `y` across it.
 */
import type { JobSettings } from './cut-optimizer.calc';

export interface SheetStockEntry {
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
  /** A positive integer: how many of this Stock there are. Absent means unlimited. */
  readonly quantity?: number;
}

export interface SheetCutListEntry {
  readonly name?: string;
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
  /** A positive integer: how many Parts of this size are needed. */
  readonly quantity: number;
  /** Whether the Part must keep its Length along the Length of the Stock: it is never turned. */
  readonly followsGrain: boolean;
}

/** The Strategies a Sheet Cutting Plan can be built with. */
export type SheetStrategyId = 'fewest-stock' | 'largest-offcut' | 'simplest-cutting';

export interface SheetJobSettings extends Omit<JobSettings, 'strategy'> {
  readonly strategy: SheetStrategyId;
  /** The shorter side of a leftover must reach it, as its longer side the Minimum Offcut Length. */
  readonly minimumOffcutWidthMillimetres: number;
}

export interface SheetCutOptimizerInput {
  readonly stock: readonly SheetStockEntry[];
  readonly cutList: readonly SheetCutListEntry[];
  readonly settings: SheetJobSettings;
}

/** A rectangle on a Stock: `lengthMillimetres` runs along the Stock's Length, `widthMillimetres` across it. */
export interface SheetRectangle {
  readonly xMillimetres: number;
  readonly yMillimetres: number;
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
}

export interface PlacedSheetPart {
  readonly name?: string;
  /** Position in `SheetCutOptimizerInput.cutList` of the entry this Part comes from. */
  readonly cutListEntryIndex: number;
  /** The Part's own Length and Width, as in the Cut List. */
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
  /** Turned a quarter turn: the Part's Length runs across the Stock. */
  readonly turned: boolean;
  /** Where the Part is on the Stock. */
  readonly rectangle: SheetRectangle;
}

/**
 * One Cut, through the whole of `piece`. `along` runs along the Stock's Length (at `y` equal to the
 * position), `across` runs across it (at `x` equal to the position). The Kerf starts at the
 * position, so the piece before it ends there and the piece after it starts one Kerf later.
 */
export interface SheetCut {
  readonly piece: SheetRectangle;
  readonly direction: 'along' | 'across';
  readonly positionMillimetres: number;
}

/** What is left of a Stock beside its Parts, the Trim and the Kerf. */
export interface SheetLeftover {
  /** `offcut`: its sides reach the Minimum Offcut Length and Width; else `waste`. */
  readonly kind: 'offcut' | 'waste';
  readonly rectangle: SheetRectangle;
}

export interface SheetLayout {
  /** Position in `SheetCutOptimizerInput.stock` of the Stock entry this Stock comes from. */
  readonly stockEntryIndex: number;
  readonly stockLengthMillimetres: number;
  readonly stockWidthMillimetres: number;
  readonly parts: readonly PlacedSheetPart[];
  /**
   * The Cuts in the order they are made, starting from the Stock less its Trim (the Trim Cuts are
   * not listed). Each divides a whole piece that the Cuts before it left.
   */
  readonly cutSequence: readonly SheetCut[];
  readonly leftovers: readonly SheetLeftover[];
}

export interface UnplacedSheetPart {
  readonly name?: string;
  /** Position in `SheetCutOptimizerInput.cutList` of the entry this Part comes from. */
  readonly cutListEntryIndex: number;
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
  /**
   * `too-big`: fits no Stock entry less its Trim, even turned when it may be turned;
   * `insufficient-stock`: would fit, but the limited Stock it fits ran out and no unlimited entry
   * fits it.
   */
  readonly reason: 'too-big' | 'insufficient-stock';
}

/** Identical layouts: same Stock size, Parts, Cut Sequence and leftovers. */
export interface SheetLayoutGroup {
  /** The first of the identical layouts, in plan order. */
  readonly layout: SheetLayout;
  readonly count: number;
}

export interface SheetStockUsed {
  readonly stockLengthMillimetres: number;
  readonly stockWidthMillimetres: number;
  /** How many Stock of this size the plan uses (how many to buy from unlimited entries). */
  readonly count: number;
}

export interface SheetOffcut {
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
}

export interface SheetPlanTotals {
  /** Ordered from the shortest Stock Length to the longest, then the narrowest Width first. */
  readonly stockUsed: readonly SheetStockUsed[];
  /** The area of every Stock used. */
  readonly stockAreaSquareMillimetres: number;
  /** Leftover Waste plus Trim plus Kerf, over every Stock. */
  readonly wasteAreaSquareMillimetres: number;
  /** Waste as a percentage of the area of the Stock used; 0 when no Stock is used. */
  readonly wastePercentage: number;
  /** Every Offcut, in layout order. */
  readonly offcuts: readonly SheetOffcut[];
}

export interface SheetCuttingPlan {
  readonly layouts: readonly SheetLayout[];
  readonly groups: readonly SheetLayoutGroup[];
  readonly totals: SheetPlanTotals;
  readonly unplacedParts: readonly UnplacedSheetPart[];
}

/** Turns the input into a Sheet Cutting Plan following one optimization criterion. */
export type SheetStrategy = (input: SheetCutOptimizerInput) => SheetCuttingPlan;

/** Absorbs floating-point noise (`0.1 + 0.2`) when comparing measurements in millimetres. */
const EPSILON_MILLIMETRES = 1e-9;

/** Trim is taken from both ends of the Length and from both edges of the Width. */
const TRIMMED_EDGES_EACH_WAY = 2;

const PERCENT = 100;

interface Rectangle {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly width: number;
}

interface Part {
  readonly name?: string;
  readonly length: number;
  readonly width: number;
  readonly followsGrain: boolean;
  /** Position in the Cut List of the entry it comes from. */
  readonly entryIndex: number;
  /** Position in the Cut List, one per unit of quantity; Unplaced Parts are reported in this order. */
  readonly order: number;
}

/** How a Part lies on a Stock: its measurements along and across the Stock's Length. */
interface Footprint {
  readonly length: number;
  readonly width: number;
  readonly turned: boolean;
}

interface Entry {
  readonly index: number;
  readonly length: number;
  readonly width: number;
  readonly usable: Rectangle;
  /** `Infinity` for unlimited Stock. */
  readonly quantity: number;
}

/** A piece of a Stock: divided by a Cut (`split`), a Part (`part`), or else a leftover. */
interface Piece {
  readonly rectangle: Rectangle;
  split?: { readonly cut: SheetCut; readonly pieces: readonly Piece[] };
  part?: { readonly part: Part; readonly footprint: Footprint };
}

/** One Stock cut, before it becomes a layout. */
interface CutStock {
  readonly entry: Entry;
  readonly root: Piece;
  /** In the order they were placed. */
  readonly parts: readonly Part[];
  /** The order to make the Cuts in, when not each piece's Cuts in turn (see `cutSequence`). */
  readonly cutSequence?: readonly SheetCut[];
}

/** One Stock being cut by the fewest Stock Strategy. */
interface Bin extends CutStock {
  /** The pieces still uncut and without a Part, where the next Parts can go. */
  readonly free: Piece[];
  readonly parts: Part[];
}

type Direction = SheetCut['direction'];

/** How Parts are cut free once placed. */
interface Method {
  /** Whether a Part placed in a corner of a piece is cut free across first, else along first. */
  readonly acrossFirst: boolean;
  readonly kerfMillimetres: number;
}

interface Candidate {
  readonly bins: readonly CutStock[];
  /** By Part `order`. */
  readonly unplaced: ReadonlyMap<number, UnplacedSheetPart['reason']>;
}

function isUnlimited(entry: Entry): boolean {
  return entry.quantity === Infinity;
}

function area(rectangle: { readonly length: number; readonly width: number }): number {
  return rectangle.length * rectangle.width;
}

function sum(total: number, value: number): number {
  return total + value;
}

/** Compares costs position by position, a missing Offcut counting as 0. Negative when `a` is better. */
function compare(costA: readonly number[], costB: readonly number[]): number {
  for (let position = 0; position < Math.max(costA.length, costB.length); position++) {
    const difference = (costA[position] ?? 0) - (costB[position] ?? 0);
    if (Math.abs(difference) > EPSILON_MILLIMETRES) {
      return difference;
    }
  }
  return 0;
}

function toRectangle({ x, y, length, width }: Rectangle): SheetRectangle {
  return { xMillimetres: x, yMillimetres: y, lengthMillimetres: length, widthMillimetres: width };
}

/** Adds `name` only when there is one, so unnamed Parts have no `name` key. */
function withName<T extends object>(
  value: T,
  name: string | undefined,
): T & { readonly name?: string } {
  return name === undefined ? value : { name, ...value };
}

/** The ways a Part may lie on a Stock: as it is, then turned unless it Follows Grain. */
function footprints(part: Part): Footprint[] {
  const straight = { length: part.length, width: part.width, turned: false };
  return part.followsGrain
    ? [straight]
    : [straight, { length: part.width, width: part.length, turned: true }];
}

function fits(footprint: Footprint, rectangle: Rectangle): boolean {
  return (
    footprint.length <= rectangle.length + EPSILON_MILLIMETRES &&
    footprint.width <= rectangle.width + EPSILON_MILLIMETRES
  );
}

function fitsEntry(part: Part, entry: Entry): boolean {
  return footprints(part).some((footprint) => fits(footprint, entry.usable));
}

function newBin(entry: Entry): Bin {
  const root: Piece = { rectangle: entry.usable };
  return { entry, root, free: [root], parts: [] };
}

interface Placement {
  readonly bin: Bin;
  readonly piece: Piece;
  readonly footprint: Footprint;
  readonly score: readonly number[];
}

/**
 * The free piece the Part fits best: the smallest, then the way that leaves the shortest side
 * over; the first one found between equals.
 */
function bestPlacement(bins: readonly Bin[], part: Part): Placement | undefined {
  let best: Placement | undefined;
  for (const bin of bins) {
    for (const piece of bin.free) {
      for (const footprint of footprints(part)) {
        if (!fits(footprint, piece.rectangle)) {
          continue;
        }
        const { rectangle } = piece;
        const score = [
          area(rectangle),
          Math.min(rectangle.length - footprint.length, rectangle.width - footprint.width),
        ];
        if (best === undefined || compare(score, best.score) < 0) {
          best = { bin, piece, footprint, score };
        }
      }
    }
  }
  return best;
}

/**
 * Cuts `piece` in two at `size` from its start, `across` or `along` the Stock. Returns the piece
 * before the Cut, then the one after it when the Kerf leaves anything.
 */
function divide(
  piece: Piece,
  { direction, size }: { readonly direction: Direction; readonly size: number },
  kerfMillimetres: number,
): Piece[] {
  const { rectangle } = piece;
  const across = direction === 'across';
  const start = across ? rectangle.x : rectangle.y;
  const rest = (across ? rectangle.length : rectangle.width) - size - kerfMillimetres;
  const next = start + size + kerfMillimetres;
  const pieces: Piece[] = [
    { rectangle: across ? { ...rectangle, length: size } : { ...rectangle, width: size } },
  ];
  if (rest > EPSILON_MILLIMETRES) {
    pieces.push({
      rectangle: across
        ? { ...rectangle, x: next, length: rest }
        : { ...rectangle, y: next, width: rest },
    });
  }
  piece.split = {
    cut: { piece: toRectangle(rectangle), direction, positionMillimetres: start + size },
    pieces,
  };
  return pieces;
}

/**
 * Puts the Part in the corner of the piece, cutting it free with at most one Cut each way. A side
 * the Part fills exactly needs no Cut, so it loses no Kerf.
 */
function place(
  { bin, piece, footprint }: Placement,
  part: Part,
  { acrossFirst, kerfMillimetres }: Method,
): void {
  const directions: Direction[] = acrossFirst ? ['across', 'along'] : ['along', 'across'];
  const freed: Piece[] = [];
  let target = piece;
  for (const direction of directions) {
    const across = direction === 'across';
    const size = across ? footprint.length : footprint.width;
    const extent = across ? target.rectangle.length : target.rectangle.width;
    if (size < extent - EPSILON_MILLIMETRES) {
      const [first, ...rest] = divide(target, { direction, size }, kerfMillimetres);
      freed.push(...rest);
      target = first;
    }
  }
  target.part = { part, footprint };
  bin.free.splice(bin.free.indexOf(piece), 1, ...freed);
  bin.parts.push(part);
}

/**
 * The Stock entry a new Stock is taken from for the Part: the largest on hand that holds it, else
 * the largest to buy; `undefined` when none is left that holds it.
 */
function chooseEntry(
  part: Part,
  entries: readonly Entry[],
  remaining: readonly number[],
): number | undefined {
  const fitting = entries.flatMap((entry, index) =>
    remaining[index] > 0 && fitsEntry(part, entry) ? [index] : [],
  );
  const onHand = fitting.filter((index) => !isUnlimited(entries[index]));
  // Entries are sorted smallest first within each group, so the last is the largest.
  return (onHand.length > 0 ? onHand : fitting).at(-1);
}

/**
 * Places each Part, in the given order, where it fits best on the Stock already used, else on a new
 * Stock (see `chooseEntry`), else it is an Unplaced Part.
 */
function pack(parts: readonly Part[], entries: readonly Entry[], method: Method): Candidate {
  const remaining = entries.map((entry) => entry.quantity);
  const bins: Bin[] = [];
  const unplaced = new Map<number, UnplacedSheetPart['reason']>();
  for (const part of parts) {
    let placement = bestPlacement(bins, part);
    if (placement === undefined) {
      const choice = chooseEntry(part, entries, remaining);
      if (choice === undefined) {
        const fitsAny = entries.some((entry) => fitsEntry(part, entry));
        unplaced.set(part.order, fitsAny ? 'insufficient-stock' : 'too-big');
        continue;
      }
      remaining[choice] -= 1;
      const bin = newBin(entries[choice]);
      bins.push(bin);
      // The entry was chosen because the Part fits it.
      placement = bestPlacement([bin], part)!;
    }
    place(placement, part, method);
  }
  return { bins, unplaced };
}

/**
 * Packs the Parts of one Stock again onto a Stock of `entry`, the same way. `undefined` when they do
 * not all fit.
 */
function repack(parts: readonly Part[], entry: Entry, method: Method): CutStock | undefined {
  const { bins, unplaced } = pack(parts, [{ ...entry, quantity: 1 }], method);
  // The Bin keeps `entry` itself, so a Stock to buy is still counted as one.
  return unplaced.size === 0 ? { ...bins[0], entry } : undefined;
}

/** Cuts every Part of `parts` out of one Stock of `entry`; `undefined` when they do not all fit. */
type Refit = (parts: readonly Part[], entry: Entry) => CutStock | undefined;

/**
 * Moves each Stock, in plan order, onto the smallest Stock on hand that holds its Parts, else the
 * smallest to buy. `undefined` when the Stock runs out before every Stock has moved.
 */
function shrink(
  candidate: Candidate,
  entries: readonly Entry[],
  refit: Refit,
): Candidate | undefined {
  const remaining = entries.map((entry) => entry.quantity);
  const bins: CutStock[] = [];
  for (const bin of candidate.bins) {
    let moved: CutStock | undefined;
    for (const [index, entry] of entries.entries()) {
      moved = remaining[index] > 0 ? refit(bin.parts, entry) : undefined;
      if (moved !== undefined) {
        remaining[index] -= 1;
        break;
      }
    }
    if (moved === undefined) {
      return undefined;
    }
    bins.push(moved);
  }
  return { bins, unplaced: candidate.unplaced };
}

/** Every piece of a Stock that is not divided, in the order of its Cut Sequence. */
function uncutPieces(piece: Piece): Piece[] {
  return piece.split === undefined ? [piece] : piece.split.pieces.flatMap(uncutPieces);
}

function cutSequence(piece: Piece): SheetCut[] {
  return piece.split === undefined
    ? []
    : [piece.split.cut, ...piece.split.pieces.flatMap(cutSequence)];
}

function leftoverKind(rectangle: Rectangle, settings: SheetJobSettings): SheetLeftover['kind'] {
  const longer = Math.max(rectangle.length, rectangle.width);
  const shorter = Math.min(rectangle.length, rectangle.width);
  return longer >= settings.minimumOffcutLengthMillimetres - EPSILON_MILLIMETRES &&
    shorter >= settings.minimumOffcutWidthMillimetres - EPSILON_MILLIMETRES
    ? 'offcut'
    : 'waste';
}

function toLayout(bin: CutStock, settings: SheetJobSettings): SheetLayout {
  const pieces = uncutPieces(bin.root);
  return {
    stockEntryIndex: bin.entry.index,
    stockLengthMillimetres: bin.entry.length,
    stockWidthMillimetres: bin.entry.width,
    parts: pieces.flatMap(({ part, rectangle }) =>
      part === undefined
        ? []
        : [
            withName(
              {
                cutListEntryIndex: part.part.entryIndex,
                lengthMillimetres: part.part.length,
                widthMillimetres: part.part.width,
                turned: part.footprint.turned,
                rectangle: toRectangle(rectangle),
              },
              part.part.name,
            ),
          ],
    ),
    cutSequence: bin.cutSequence ?? cutSequence(bin.root),
    leftovers: pieces
      .filter((piece) => piece.part === undefined)
      .map(({ rectangle }) => ({
        kind: leftoverKind(rectangle, settings),
        rectangle: toRectangle(rectangle),
      })),
  };
}

function stockArea(layout: SheetLayout): number {
  return layout.stockLengthMillimetres * layout.stockWidthMillimetres;
}

function rectangleArea(rectangle: SheetRectangle): number {
  return rectangle.lengthMillimetres * rectangle.widthMillimetres;
}

function offcutsOf(layout: SheetLayout): SheetRectangle[] {
  return layout.leftovers
    .filter((leftover) => leftover.kind === 'offcut')
    .map((leftover) => leftover.rectangle);
}

/** Groups identical layouts with a count, in order of first appearance. */
function groupLayouts(layouts: readonly SheetLayout[]): SheetLayoutGroup[] {
  const groups = new Map<string, { layout: SheetLayout; count: number }>();
  for (const layout of layouts) {
    const { stockEntryIndex: _entry, ...shape } = layout;
    const key = JSON.stringify(shape);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { layout, count: 1 });
    } else {
      group.count += 1;
    }
  }
  return [...groups.values()];
}

/** Totals the plan. Waste is whatever is neither a Part nor an Offcut: leftover Waste, Trim and Kerf. */
function totalLayouts(layouts: readonly SheetLayout[]): SheetPlanTotals {
  const counts = new Map<string, SheetStockUsed>();
  let stockAreaSquareMillimetres = 0;
  let wasteAreaSquareMillimetres = 0;
  for (const layout of layouts) {
    const key = `${layout.stockLengthMillimetres}x${layout.stockWidthMillimetres}`;
    counts.set(key, {
      stockLengthMillimetres: layout.stockLengthMillimetres,
      stockWidthMillimetres: layout.stockWidthMillimetres,
      count: (counts.get(key)?.count ?? 0) + 1,
    });
    const kept = [...layout.parts.map((placed) => placed.rectangle), ...offcutsOf(layout)];
    stockAreaSquareMillimetres += stockArea(layout);
    wasteAreaSquareMillimetres += stockArea(layout) - kept.map(rectangleArea).reduce(sum, 0);
  }
  return {
    stockUsed: [...counts.values()].sort(
      (a, b) =>
        a.stockLengthMillimetres - b.stockLengthMillimetres ||
        a.stockWidthMillimetres - b.stockWidthMillimetres,
    ),
    stockAreaSquareMillimetres,
    wasteAreaSquareMillimetres,
    wastePercentage:
      stockAreaSquareMillimetres > 0
        ? (wasteAreaSquareMillimetres / stockAreaSquareMillimetres) * PERCENT
        : 0,
    offcuts: layouts.flatMap(offcutsOf).map(({ lengthMillimetres, widthMillimetres }) => ({
      lengthMillimetres,
      widthMillimetres,
    })),
  };
}

/** What a Strategy minimizes, most important first; compared with `compare`. */
type Cost = (candidate: Candidate, layouts: readonly SheetLayout[]) => number[];

/** The area of every Offcut of the layouts, largest first. */
function offcutAreas(layouts: readonly SheetLayout[]): number[] {
  return layouts
    .flatMap(offcutsOf)
    .map(rectangleArea)
    .sort((a, b) => b - a);
}

function boughtCount(candidate: Candidate): number {
  return candidate.bins.filter((bin) => isUnlimited(bin.entry)).length;
}

/**
 * What the Fewest Stock Strategy minimizes, most important first: Unplaced Parts, Stock to buy,
 * Stock used, area used, then the Offcuts from largest to smallest, negated so that larger is
 * smaller.
 */
const fewestStockCost: Cost = (candidate, layouts) => [
  candidate.unplaced.size,
  boughtCount(candidate),
  layouts.length,
  layouts.map(stockArea).reduce(sum, 0),
  ...offcutAreas(layouts).map((offcut) => -offcut),
];

/**
 * What the Largest Offcut Strategy minimizes, most important first: Unplaced Parts, Stock to buy,
 * Stock used, the Offcuts from largest to smallest (negated so that larger is smaller), then area
 * used. Each Part placed leaves at most one more leftover on its Stock, so the Offcuts get one slot
 * per Stock and per Part placed: as many in every plan they decide between, so the area used always
 * comes after them.
 */
const largestOffcutCost: Cost = (candidate, layouts) => {
  const offcuts = offcutAreas(layouts);
  const offcutSlots = candidate.bins.reduce((total, bin) => total + 1 + bin.parts.length, 0);
  return [
    candidate.unplaced.size,
    boughtCount(candidate),
    layouts.length,
    ...Array.from({ length: offcutSlots }, (_, slot) => -(offcuts[slot] ?? 0)),
    layouts.map(stockArea).reduce(sum, 0),
  ];
};

/** A candidate with its layouts and its cost. */
interface Scored {
  readonly candidate: Candidate;
  readonly layouts: readonly SheetLayout[];
  readonly cost: readonly number[];
}

/** What a search for a better Cutting Plan works with. */
interface Search {
  readonly entries: readonly Entry[];
  /** Both ways of cutting Parts free: across first, then along first. */
  readonly methods: readonly Method[];
  readonly settings: SheetJobSettings;
  readonly cost: Cost;
}

function scored(candidate: Candidate, { settings, cost }: Search): Scored {
  const layouts = candidate.bins.map((bin) => toLayout(bin, settings));
  return { candidate, layouts, cost: cost(candidate, layouts) };
}

/**
 * The same Stock cut another way: the Parts of each Stock packed again onto it, both ways, and the
 * Parts of each two Stock packed again onto each other's Stock, both ways, wherever they all fit.
 * The Stock used stays the same, so the quantity of each entry still holds.
 */
function restockings({ bins, unplaced }: Candidate, { methods }: Search): Candidate[] {
  /** The Bins with the one at each position of `changes` replaced; none when a Part did not fit. */
  const replaced = (changes: readonly (readonly [number, CutStock | undefined])[]): Candidate[] => {
    const replacements = new Map(changes);
    return [...replacements.values()].includes(undefined)
      ? []
      : [{ bins: bins.map((bin, position) => replacements.get(position) ?? bin), unplaced }];
  };
  const recut = bins.flatMap((bin, position) =>
    methods.flatMap((method) => replaced([[position, repack(bin.parts, bin.entry, method)]])),
  );
  // Each pair once: swapping the second with the first gives the same Stock.
  const swapped = bins.flatMap((first, firstPosition) =>
    bins.flatMap((second, secondPosition) =>
      secondPosition > firstPosition
        ? methods.flatMap((method) =>
            replaced([
              [firstPosition, repack(first.parts, second.entry, method)],
              [secondPosition, repack(second.parts, first.entry, method)],
            ]),
          )
        : [],
    ),
  );
  return [...recut, ...swapped];
}

/**
 * Repeatedly cuts one Stock the other way, or swaps the Stock of two layouts, while that lowers the
 * `cost` of the Cutting Plan, until nothing does.
 */
function restock(start: Scored, search: Search): Scored {
  let best = start;
  for (;;) {
    const better = restockings(best.candidate, search)
      .map((candidate) => scored(candidate, search))
      .find((option) => compare(option.cost, best.cost) < 0);
    if (better === undefined) {
      return best;
    }
    best = better;
  }
}

/** The Stock entries: on hand (limited) before to buy (unlimited), each smallest usable area first. */
function toEntries(stock: readonly SheetStockEntry[], trimMillimetres: number): Entry[] {
  return stock
    .map((entry, index) => ({
      index,
      length: entry.lengthMillimetres,
      width: entry.widthMillimetres,
      usable: {
        x: trimMillimetres,
        y: trimMillimetres,
        length: entry.lengthMillimetres - TRIMMED_EDGES_EACH_WAY * trimMillimetres,
        width: entry.widthMillimetres - TRIMMED_EDGES_EACH_WAY * trimMillimetres,
      },
      quantity: entry.quantity ?? Infinity,
    }))
    .sort(
      (a, b) => Number(isUnlimited(a)) - Number(isUnlimited(b)) || area(a.usable) - area(b.usable),
    );
}

/** One Part per unit of quantity, largest area first, Cut List order between equals. */
function toParts(cutList: readonly SheetCutListEntry[]): Part[] {
  return cutList
    .flatMap((entry, entryIndex) =>
      Array.from({ length: entry.quantity }, () => ({
        entryIndex,
        name: entry.name,
        length: entry.lengthMillimetres,
        width: entry.widthMillimetres,
        followsGrain: entry.followsGrain,
      })),
    )
    .map((part, order) => ({ ...part, order }))
    .sort((a, b) => area(b) - area(a));
}

/** What a Strategy plans from: the input read into Stock entries and Parts. */
interface Planning {
  readonly entries: readonly Entry[];
  readonly parts: readonly Part[];
  readonly settings: SheetJobSettings;
}

function toPlanning({ stock, cutList, settings }: SheetCutOptimizerInput): Planning {
  return {
    entries: toEntries(stock, settings.trimMillimetres),
    parts: toParts(cutList),
    settings,
  };
}

/** The candidate plan with each Stock moved onto the smallest Stock that holds it, when it can be. */
function withShrunk(candidate: Candidate, entries: readonly Entry[], refit: Refit): Candidate[] {
  const shrunk = shrink(candidate, entries, refit);
  return shrunk === undefined ? [candidate] : [candidate, shrunk];
}

function toPlan(
  layouts: readonly SheetLayout[],
  unplaced: Candidate['unplaced'],
  parts: readonly Part[],
): SheetCuttingPlan {
  return {
    layouts,
    groups: groupLayouts(layouts),
    totals: totalLayouts(layouts),
    unplacedParts: [...parts]
      .sort((a, b) => a.order - b.order)
      .filter((part) => unplaced.has(part.order))
      .map((part) =>
        withName(
          {
            cutListEntryIndex: part.entryIndex,
            lengthMillimetres: part.length,
            widthMillimetres: part.width,
            reason: unplaced.get(part.order)!,
          },
          part.name,
        ),
      ),
  };
}

/**
 * The candidate plan that costs least, the first found between equals, made into a Cutting Plan.
 * `candidates` is never empty.
 */
function cheapest(
  candidates: readonly Candidate[],
  { parts, settings }: Planning,
  costOf: Cost,
): SheetCuttingPlan {
  let best: { layouts: SheetLayout[]; unplaced: Candidate['unplaced']; cost: number[] } | undefined;
  for (const candidate of candidates) {
    const layouts = candidate.bins.map((bin) => toLayout(bin, settings));
    const candidateCost = costOf(candidate, layouts);
    if (best === undefined || compare(candidateCost, best.cost) < 0) {
      best = { layouts, unplaced: candidate.unplaced, cost: candidateCost };
    }
  }
  return toPlan(best!.layouts, best!.unplaced, parts);
}

/** A Part in a Strip: how it lies, and its measurements along the Strip (`run`) and across it. */
interface PartInStrip {
  readonly part: Part;
  readonly footprint: Footprint;
  readonly run: number;
  readonly depth: number;
}

/** How a Stock is cut into Strips: the way they run, and the Kerf of each Cut. */
interface StripCutting {
  readonly direction: Direction;
  readonly kerfMillimetres: number;
}

interface Strip {
  /** Across the Strip: the depth of the Part that started it. */
  readonly depth: number;
  /** Along the Strip, from its start to the end of its last piece. */
  used: number;
  readonly pieces: PartInStrip[];
}

/** A rectangle's measurements along Strips running `direction` (`run`) and across them (`depth`). */
function runAndDepth(
  { length, width }: { readonly length: number; readonly width: number },
  direction: Direction,
): { run: number; depth: number } {
  return direction === 'along' ? { run: length, depth: width } : { run: width, depth: length };
}

/** The Part as it lies in Strips running `direction`: its run along them and its depth across. */
function inStrip(part: Part, footprint: Footprint, direction: Direction): PartInStrip {
  return { part, footprint, ...runAndDepth(footprint, direction) };
}

/**
 * The ways the Part may lie in Strips running `direction`, the shallowest first, so that a Part free
 * to turn starts a Strip lying along it.
 */
function waysInStrip(part: Part, direction: Direction): PartInStrip[] {
  return footprints(part)
    .map((footprint) => inStrip(part, footprint, direction))
    .sort((a, b) => a.depth - b.depth);
}

/**
 * Fills one Stock of `entry` with Strips running `direction`, from edge to edge of the Stock less
 * its Trim. Takes the Parts deepest first, as they start their Strips, and as given between equals:
 * each goes into the first Strip it fits, lying the deepest way that fits, which leaves the least
 * of the Strip to cut away; else it starts a new Strip; else it is left for another Stock. Each
 * piece of a Strip holds one Part.
 */
function fillStrips(
  parts: readonly Part[],
  entry: Entry,
  { direction, kerfMillimetres }: StripCutting,
): Strip[] {
  const usable = runAndDepth(entry.usable, direction);
  const strips: Strip[] = [];
  let depthUsed = 0;
  const deepestFirst = parts
    .map((part) => waysInStrip(part, direction))
    .sort(([a], [b]) => b.depth - a.depth);
  for (const ways of deepestFirst) {
    const joined = strips
      .map((strip) => ({
        strip,
        piece: ways
          .filter(
            (piece) =>
              piece.depth <= strip.depth + EPSILON_MILLIMETRES &&
              strip.used + kerfMillimetres + piece.run <= usable.run + EPSILON_MILLIMETRES,
          )
          .at(-1),
      }))
      .find(({ piece }) => piece !== undefined);
    if (joined?.piece !== undefined) {
      joined.strip.used += kerfMillimetres + joined.piece.run;
      joined.strip.pieces.push(joined.piece);
      continue;
    }
    const start = strips.length > 0 ? depthUsed + kerfMillimetres : 0;
    const opening = ways.find(
      (piece) =>
        piece.run <= usable.run + EPSILON_MILLIMETRES &&
        start + piece.depth <= usable.depth + EPSILON_MILLIMETRES,
    );
    if (opening !== undefined) {
      strips.push({ depth: opening.depth, used: opening.run, pieces: [opening] });
      depthUsed = start + opening.depth;
    }
  }
  return strips;
}

/**
 * Cuts `piece` at `size` from its start, running `direction`, unless `size` fills it: the piece
 * before the Cut, then what is left after it, if anything.
 */
function cutOff(
  piece: Piece,
  { direction, size }: { readonly direction: Direction; readonly size: number },
  kerfMillimetres: number,
): [Piece, Piece | undefined] {
  const extent = direction === 'across' ? piece.rectangle.length : piece.rectangle.width;
  if (size >= extent - EPSILON_MILLIMETRES) {
    return [piece, undefined];
  }
  const [before, after] = divide(piece, { direction, size }, kerfMillimetres);
  return [before, after];
}

/** A Cut, with its measurement: how far it is from the start of the piece it divides. */
interface MeasuredCut {
  readonly cut: SheetCut;
  readonly measurement: number;
}

/** The Cuts of a stage at the same measurement next to each other, the largest first. */
function byMeasurement(cuts: readonly MeasuredCut[]): SheetCut[] {
  // Stable, so Cuts at the same measurement stay in the order they were made.
  return [...cuts].sort((a, b) => b.measurement - a.measurement).map(({ cut }) => cut);
}

/**
 * Cuts one Stock of `entry` into its Strips running `direction`, each Strip across into its pieces,
 * and each piece once more, running `direction`, when its Part is narrower than the Strip. The
 * deepest Strips come first, and the longest pieces first in each Strip, so that the Cut Sequence
 * can go stage by stage: every Strip, then every Cut across a Strip, then every freeing Cut; within
 * a stage, the Cuts at the same measurement together, the largest first. As each Strip and each
 * piece is cut from what the Cut before it left, its Cuts keep that order.
 */
function cutStrips(
  entry: Entry,
  strips: readonly Strip[],
  { direction, kerfMillimetres }: StripCutting,
): CutStock {
  const root: Piece = { rectangle: entry.usable };
  const across: Direction = direction === 'along' ? 'across' : 'along';
  const stripCuts: MeasuredCut[] = [];
  const acrossCuts: MeasuredCut[] = [];
  const freeingCuts: MeasuredCut[] = [];
  /** Cuts `piece` (see `cutOff`), adding the Cut, if it makes one, to the Cuts of its stage. */
  const cutInStage = (
    piece: Piece,
    at: { readonly direction: Direction; readonly size: number },
    stageCuts: MeasuredCut[],
  ): [Piece, Piece | undefined] => {
    const pieces = cutOff(piece, at, kerfMillimetres);
    if (piece.split !== undefined) {
      stageCuts.push({ cut: piece.split.cut, measurement: at.size });
    }
    return pieces;
  };
  let rest: Piece | undefined = root;
  for (const strip of [...strips].sort((a, b) => b.depth - a.depth)) {
    // Each Strip was fitted into what is left of the Stock, and each piece into what is left of
    // its Strip, so they still fit in any order.
    const [stripPiece, afterStrip] = cutInStage(rest!, { direction, size: strip.depth }, stripCuts);
    rest = afterStrip;
    let restOfStrip: Piece | undefined = stripPiece;
    for (const { part, footprint, run, depth } of [...strip.pieces].sort((a, b) => b.run - a.run)) {
      const [piece, afterPiece] = cutInStage(
        restOfStrip!,
        { direction: across, size: run },
        acrossCuts,
      );
      restOfStrip = afterPiece;
      const [freed] = cutInStage(piece, { direction, size: depth }, freeingCuts);
      freed.part = { part, footprint };
    }
  }
  return {
    entry,
    root,
    parts: strips.flatMap((strip) => strip.pieces.map((piece) => piece.part)),
    // The Strips are cut deepest first, each from what the one before it left.
    cutSequence: [
      ...stripCuts.map((measured) => measured.cut),
      ...byMeasurement(acrossCuts),
      ...byMeasurement(freeingCuts),
    ],
  };
}

/**
 * Cuts as many of `parts` as it can out of one Stock of `entry` in Strips, running whichever way
 * holds the most Part area, then needs the fewest Cuts, then keeps the largest Offcuts; along
 * between equals.
 */
function fillStock(parts: readonly Part[], entry: Entry, settings: SheetJobSettings): CutStock {
  let best: { stock: CutStock; score: number[] } | undefined;
  for (const direction of ['along', 'across'] as const) {
    const method = { direction, kerfMillimetres: settings.kerfMillimetres };
    const stock = cutStrips(entry, fillStrips(parts, entry, method), method);
    const layout = toLayout(stock, settings);
    const score = [
      -stock.parts.map(area).reduce(sum, 0),
      layout.cutSequence.length,
      ...offcutsOf(layout)
        .map(rectangleArea)
        .sort((a, b) => b - a)
        .map((offcut) => -offcut),
    ];
    if (best === undefined || compare(score, best.score) < 0) {
      best = { stock, score };
    }
  }
  return best!.stock;
}

/**
 * Packs the Parts one Stock at a time: takes a new Stock for the first Part, largest first, that a
 * Stock left holds (see `chooseEntry`), and fills it with as many of the Parts left as it holds.
 * The Parts no Stock left holds are Unplaced Parts.
 */
function packStrips(
  parts: readonly Part[],
  entries: readonly Entry[],
  settings: SheetJobSettings,
): Candidate {
  const remaining = entries.map((entry) => entry.quantity);
  const firstChoice = (left: readonly Part[]): number | undefined =>
    left
      .map((part) => chooseEntry(part, entries, remaining))
      .find((choice) => choice !== undefined);
  const bins: CutStock[] = [];
  let left = [...parts];
  for (let choice = firstChoice(left); choice !== undefined; choice = firstChoice(left)) {
    remaining[choice] -= 1;
    const stock = fillStock(left, entries[choice], settings);
    bins.push(stock);
    left = left.filter((part) => !stock.parts.includes(part));
  }
  return {
    bins,
    unplaced: new Map(
      left.map((part) => [
        part.order,
        entries.some((entry) => fitsEntry(part, entry)) ? 'insufficient-stock' : 'too-big',
      ]),
    ),
  };
}

/**
 * What the Simplest Cutting Strategy minimizes, most important first: Unplaced Parts, Stock to buy,
 * Stock used, Cuts, then as the fewest Stock Strategy (see `cost`).
 */
function simplestCost(candidate: Candidate, layouts: readonly SheetLayout[]): number[] {
  const [unplaced, toBuy, used, ...rest] = fewestStockCost(candidate, layouts);
  const cuts = layouts.map((layout) => layout.cutSequence.length).reduce(sum, 0);
  return [unplaced, toBuy, used, cuts, ...rest];
}

/**
 * The Simplest Cutting Strategy: each Stock is cut into Strips from edge to edge, all running the
 * same way, each Strip across into pieces of one Part, and each piece at most once more to free its
 * Part. Within that shape: no Unplaced Part that can be placed, Stock on hand before Stock to buy,
 * then as few Stock and Cuts as possible, then as the fewest Stock Strategy (see `simplestCost`).
 * Packs the Stock one at a time, the Strips of each running whichever way suits it (see
 * `fillStock`); tries the plan also moved onto the smallest Stock that holds each layout, and keeps
 * the cheaper, the first between equals. The Cut Sequence of each Stock goes stage by stage (see
 * `cutStrips`). Deterministic; not guaranteed optimal.
 */
const simplestCutting: SheetStrategy = (input) => {
  const planning = toPlanning(input);
  const { entries, parts, settings } = planning;
  const candidates = withShrunk(packStrips(parts, entries, settings), entries, (moved, entry) => {
    const stock = fillStock(moved, entry, settings);
    return stock.parts.length === moved.length ? stock : undefined;
  });
  return cheapest(candidates, planning, simplestCost);
};

/**
 * Builds a Strategy from what it minimizes. Places each Part, largest first, where it fits best, once
 * cutting Parts free across first and once along first; tries each plan also moved onto the smallest
 * Stock that holds each layout, and keeps the cheapest, the first found between equals; then cuts
 * single Stock the other way or swaps the Stock of two layouts while that lowers the `cost` (see
 * `restock`). Each cost puts Unplaced Parts first, so every Part the Stock can hold is placed.
 * Deterministic; not guaranteed optimal.
 */
function strategy(cost: Cost): SheetStrategy {
  return (input) => {
    const { settings } = input;
    const search: Search = {
      entries: toEntries(input.stock, settings.trimMillimetres),
      methods: [true, false].map((acrossFirst) => ({
        acrossFirst,
        kerfMillimetres: settings.kerfMillimetres,
      })),
      settings,
      cost,
    };
    const parts = toParts(input.cutList);
    let best: Scored | undefined;
    for (const method of search.methods) {
      const packed = pack(parts, search.entries, method);
      const candidates = withShrunk(packed, search.entries, (moved, entry) =>
        repack(moved, entry, method),
      );
      for (const candidate of candidates) {
        const option = scored(candidate, search);
        if (best === undefined || compare(option.cost, best.cost) < 0) {
          best = option;
        }
      }
    }
    // Both ways of cutting Parts free are always tried.
    const { layouts, candidate } = restock(best!, search);
    return toPlan(layouts, candidate.unplaced, parts);
  };
}

/**
 * The Strategies of a Sheet Job (ADR 0008). Fewest Stock: Stock on hand before Stock to buy, then as
 * few Stock and as little area as possible, then the largest Offcuts. Largest Offcut: Stock on hand
 * before Stock to buy, then as few Stock, then the largest Offcuts, then as little area.
 */
const STRATEGIES: Readonly<Record<SheetStrategyId, SheetStrategy>> = {
  'fewest-stock': strategy(fewestStockCost),
  'largest-offcut': strategy(largestOffcutCost),
  'simplest-cutting': simplestCutting,
};

/** Whether `value` names one of the Sheet Strategies, such as the value of a Strategy selector. */
export function isSheetStrategyId(value: string): value is SheetStrategyId {
  return Object.hasOwn(STRATEGIES, value);
}

/** Builds a Sheet Cutting Plan with the Strategy named in the job settings. */
export function planSheetCuts(input: SheetCutOptimizerInput): SheetCuttingPlan {
  return STRATEGIES[input.settings.strategy](input);
}
