import {
  isSheetStrategyId,
  planSheetCuts,
  type SheetCutListEntry,
  type SheetCuttingPlan,
  type SheetJobSettings,
  type SheetLayout,
  type SheetRectangle,
  type SheetStockEntry,
} from './sheet-cutting.calc';

const SETTINGS: SheetJobSettings = {
  kerfMillimetres: 3,
  trimMillimetres: 0,
  minimumOffcutLengthMillimetres: 300,
  minimumOffcutWidthMillimetres: 100,
  strategy: 'fewest-stock',
};

function plan(
  stock: readonly SheetStockEntry[],
  cutList: readonly SheetCutListEntry[],
  settings: Partial<SheetJobSettings> = {},
): SheetCuttingPlan {
  return planSheetCuts({ stock, cutList, settings: { ...SETTINGS, ...settings } });
}

/** A Part of the Cut List; it Follows Grain unless told otherwise, so it is never turned. */
function part(
  lengthMillimetres: number,
  widthMillimetres: number,
  more: Partial<SheetCutListEntry> = {},
): SheetCutListEntry {
  return { lengthMillimetres, widthMillimetres, quantity: 1, followsGrain: true, ...more };
}

function sheet(
  lengthMillimetres: number,
  widthMillimetres: number,
  quantity?: number,
): SheetStockEntry {
  return quantity === undefined
    ? { lengthMillimetres, widthMillimetres }
    : { lengthMillimetres, widthMillimetres, quantity };
}

/** `[x, y, length along the Stock, width across it]`. */
function rectangle([x, y, length, width]: readonly [
  number,
  number,
  number,
  number,
]): SheetRectangle {
  return {
    xMillimetres: x,
    yMillimetres: y,
    lengthMillimetres: length,
    widthMillimetres: width,
  };
}

function only(result: SheetCuttingPlan): SheetLayout {
  expect(result.layouts).toHaveLength(1);
  return result.layouts[0];
}

/** Each placed Part as `<x>,<y> <length along the Stock>x<width across it>`, plus `turned`. */
function describeParts(layout: SheetLayout): string[] {
  return layout.parts.map(
    ({ rectangle: r, turned }) =>
      `${r.xMillimetres},${r.yMillimetres} ${r.lengthMillimetres}x${r.widthMillimetres}${turned ? ' turned' : ''}`,
  );
}

function stockEntries(result: SheetCuttingPlan): number[] {
  return result.layouts.map((layout) => layout.stockEntryIndex);
}

function sameRectangle(a: SheetRectangle, b: SheetRectangle): boolean {
  return (
    a.xMillimetres === b.xMillimetres &&
    a.yMillimetres === b.yMillimetres &&
    a.lengthMillimetres === b.lengthMillimetres &&
    a.widthMillimetres === b.widthMillimetres
  );
}

function byPosition(a: SheetRectangle, b: SheetRectangle): number {
  return a.xMillimetres - b.xMillimetres || a.yMillimetres - b.yMillimetres;
}

/** The Stock of a layout less its Trim. */
function usableStock(layout: SheetLayout, trim: number): SheetRectangle {
  return rectangle([
    trim,
    trim,
    layout.stockLengthMillimetres - 2 * trim,
    layout.stockWidthMillimetres - 2 * trim,
  ]);
}

type SheetCut = SheetLayout['cutSequence'][number];

/** The pieces `cut` divides `piece` into: before it, then after its Kerf when anything is left. */
function split(piece: SheetRectangle, cut: SheetCut, kerf: number): SheetRectangle[] {
  const across = cut.direction === 'across';
  const start = across ? piece.xMillimetres : piece.yMillimetres;
  const end = start + (across ? piece.lengthMillimetres : piece.widthMillimetres);
  const first = cut.positionMillimetres - start;
  const rest = end - cut.positionMillimetres - kerf;
  const next = across
    ? [
        { ...piece, lengthMillimetres: first },
        { ...piece, xMillimetres: cut.positionMillimetres + kerf, lengthMillimetres: rest },
      ]
    : [
        { ...piece, widthMillimetres: first },
        { ...piece, yMillimetres: cut.positionMillimetres + kerf, widthMillimetres: rest },
      ];
  return next.filter((_, position) => position === 0 || rest > 0);
}

/**
 * Makes the Cuts of a layout one by one on the Stock less its Trim, as a woodworker would: each Cut
 * must divide a whole piece there is at that moment, from edge to edge, losing one Kerf after its
 * position. Returns the pieces there are at the end.
 */
function replay(layout: SheetLayout, kerf: number, trim: number): SheetRectangle[] {
  const pieces = [usableStock(layout, trim)];
  for (const cut of layout.cutSequence) {
    expect(pieces).toContainEqual(cut.piece);
    const index = pieces.findIndex((piece) => sameRectangle(piece, cut.piece));
    const piece = pieces[index];
    const across = cut.direction === 'across';
    const start = across ? piece.xMillimetres : piece.yMillimetres;
    const end = start + (across ? piece.lengthMillimetres : piece.widthMillimetres);
    expect(cut.positionMillimetres).toBeGreaterThan(start);
    expect(cut.positionMillimetres).toBeLessThan(end);
    pieces.splice(index, 1, ...split(piece, cut, kerf));
  }
  return pieces;
}

interface KerfAndTrim {
  readonly kerf: number;
  readonly trim: number;
}

/** The stage of a Cut: a Strip, a Cut across a Strip, or a Cut that frees a Part. */
type Stage = 'strip' | 'across-strip' | 'freeing';

/** A Cut of a layout: its stage, and how far it is from the start of the piece it divides. */
interface StagedCut {
  readonly stage: Stage;
  readonly measurement: number;
}

/**
 * The stage of each Cut of a layout cut in at most three stages with Strips running `strips`, or
 * `undefined` when it is not: a Cut on the Stock, or on what is left of it, runs `strips` and makes
 * Strips; a Cut on a Strip runs the other way and makes pieces; a piece takes at most one more Cut,
 * running `strips`, and then holds at most one Part.
 */
function cutStages(
  layout: SheetLayout,
  strips: SheetCut['direction'],
  { kerf, trim }: KerfAndTrim,
): StagedCut[] | undefined {
  // 0: the Stock or what is left of it; 1: a Strip or a piece of it; 2: what a freeing Cut left.
  const pieces: { rectangle: SheetRectangle; stage: number; freedBy?: number }[] = [
    { rectangle: usableStock(layout, trim), stage: 0 },
  ];
  const staged: StagedCut[] = [];
  for (const [number, cut] of layout.cutSequence.entries()) {
    const index = pieces.findIndex((piece) => sameRectangle(piece.rectangle, cut.piece));
    const stage = index === -1 ? 2 : pieces[index].stage;
    if (stage === 2) {
      return undefined;
    }
    const withStrips = cut.direction === strips;
    const next = stage === 0 ? (withStrips ? 0 : 1) : withStrips ? 2 : 1;
    const start = cut.direction === 'across' ? cut.piece.xMillimetres : cut.piece.yMillimetres;
    staged.push({
      stage: next === 0 ? 'strip' : next === 1 ? 'across-strip' : 'freeing',
      measurement: cut.positionMillimetres - start,
    });
    const children = split(cut.piece, cut, kerf).map((child) => ({
      rectangle: child,
      stage: next,
      freedBy: next === 2 ? number : undefined,
    }));
    pieces.splice(index, 1, ...children);
  }
  // Each freeing Cut frees one Part: never two Parts from the same piece.
  const freeingCuts = pieces
    .filter((piece) => piece.freedBy !== undefined)
    .filter((piece) =>
      layout.parts.some((placed) => sameRectangle(placed.rectangle, piece.rectangle)),
    )
    .map((piece) => piece.freedBy);
  return new Set(freeingCuts).size === freeingCuts.length ? staged : undefined;
}

/** Whether the layout is cut in at most three stages with its Strips running either way. */
function cutInThreeStages(layout: SheetLayout, waste: KerfAndTrim): boolean {
  return (['along', 'across'] as const).some(
    (strips) => cutStages(layout, strips, waste) !== undefined,
  );
}

/**
 * Whether the Cut Sequence goes stage by stage (every Strip, then every Cut across a Strip, then
 * every freeing Cut) with the Cuts of a stage at the same measurement next to each other.
 */
function orderedByStage(staged: readonly StagedCut[]): boolean {
  const stages: Stage[] = ['strip', 'across-strip', 'freeing'];
  const stageOrder = staged.map((cut) => stages.indexOf(cut.stage));
  const inStageOrder = stageOrder.every(
    (stage, position) => position === 0 || stage >= stageOrder[position - 1],
  );
  // Within a stage, a measurement once left behind never comes back.
  const groupedByMeasurement = stages.every((stage) => {
    const measurements = staged.filter((cut) => cut.stage === stage).map((cut) => cut.measurement);
    return measurements.every(
      (measurement, position) =>
        position === 0 ||
        measurement === measurements[position - 1] ||
        !measurements.slice(0, position).includes(measurement),
    );
  });
  return inStageOrder && groupedByMeasurement;
}

describe('planSheetCuts', () => {
  describe('Cuts and Kerf', () => {
    it('makes no Cut for one Part that fills the whole Stock', () => {
      const layout = only(plan([sheet(2440, 1220)], [part(2440, 1220)]));

      expect(layout).toEqual({
        stockEntryIndex: 0,
        stockLengthMillimetres: 2440,
        stockWidthMillimetres: 1220,
        parts: [
          {
            cutListEntryIndex: 0,
            lengthMillimetres: 2440,
            widthMillimetres: 1220,
            turned: false,
            rectangle: rectangle([0, 0, 2440, 1220]),
          },
        ],
        cutSequence: [],
        leftovers: [],
      });
    });

    it('cuts a Part out of a corner with a Cut across, then a Cut along the piece it leaves', () => {
      const layout = only(plan([sheet(2440, 1220)], [part(800, 600, { name: 'side' })]));

      expect(layout.parts).toStrictEqual([
        {
          name: 'side',
          cutListEntryIndex: 0,
          lengthMillimetres: 800,
          widthMillimetres: 600,
          turned: false,
          rectangle: rectangle([0, 0, 800, 600]),
        },
      ]);
      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 2440, 1220]), direction: 'across', positionMillimetres: 800 },
        { piece: rectangle([0, 0, 800, 1220]), direction: 'along', positionMillimetres: 600 },
      ]);
      expect(layout.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([0, 603, 800, 617]) },
        { kind: 'offcut', rectangle: rectangle([803, 0, 1637, 1220]) },
      ]);
    });

    it('cuts along first when that leaves the larger Offcut', () => {
      const layout = only(plan([sheet(2440, 1220)], [part(2000, 200)]));

      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 2440, 1220]), direction: 'along', positionMillimetres: 200 },
        { piece: rectangle([0, 0, 2440, 200]), direction: 'across', positionMillimetres: 2000 },
      ]);
      expect(layout.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([2003, 0, 437, 200]) },
        { kind: 'offcut', rectangle: rectangle([0, 203, 2440, 1017]) },
      ]);
    });

    it('cuts along first when that keeps a second Offcut and the largest is the same', () => {
      // Across first: 1500 × 1000 Offcut and 500 × 750 Waste (750 < 1000). Along first: the same
      // 1500000 mm² in a 2000 × 750 Offcut, plus a 1500 × 250 Offcut.
      const layout = only(
        plan([sheet(2000, 1000)], [part(500, 250)], {
          kerfMillimetres: 0,
          minimumOffcutLengthMillimetres: 1000,
        }),
      );

      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 2000, 1000]), direction: 'along', positionMillimetres: 250 },
        { piece: rectangle([0, 0, 2000, 250]), direction: 'across', positionMillimetres: 500 },
      ]);
      expect(layout.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([500, 0, 1500, 250]) },
        { kind: 'offcut', rectangle: rectangle([0, 250, 2000, 750]) },
      ]);
    });

    it('cuts across first when both orders leave the same Offcuts', () => {
      const layout = only(plan([sheet(1000, 1000)], [part(500, 500)]));

      expect(layout.cutSequence.map((cut) => cut.direction)).toEqual(['across', 'along']);
    });

    it('loses no Kerf on a side the Part fills exactly', () => {
      const layout = only(plan([sheet(1000, 500)], [part(498.5, 500, { quantity: 2 })]));

      expect(describeParts(layout)).toEqual(['0,0 498.5x500', '501.5,0 498.5x500']);
      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 1000, 500]), direction: 'across', positionMillimetres: 498.5 },
      ]);
      expect(layout.leftovers).toEqual([]);
    });

    it('needs a second Stock when the Kerf between two Parts does not fit', () => {
      const result = plan([sheet(1000, 500)], [part(499, 500, { quantity: 2 })]);

      expect(result.layouts.map(describeParts)).toEqual([['0,0 499x500'], ['0,0 499x500']]);
      expect(result.layouts[0].leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([502, 0, 498, 500]) },
      ]);
    });

    it('leaves no leftover where the Kerf takes all that is left beside a Part', () => {
      const layout = only(plan([sheet(1000, 500)], [part(997, 248.5, { quantity: 2 })]));

      expect(describeParts(layout)).toEqual(['0,0 997x248.5', '0,251.5 997x248.5']);
      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 1000, 500]), direction: 'across', positionMillimetres: 997 },
        { piece: rectangle([0, 0, 997, 500]), direction: 'along', positionMillimetres: 248.5 },
      ]);
      expect(layout.leftovers).toEqual([]);
    });

    it('keeps the sliver past the Kerf as a leftover', () => {
      const layout = only(plan([sheet(1000, 500)], [part(996, 500)]));

      expect(layout.leftovers).toEqual([{ kind: 'waste', rectangle: rectangle([999, 0, 1, 500]) }]);
    });

    it('makes the Cut beside a Part even with a zero Kerf', () => {
      const layout = only(plan([sheet(1000, 500)], [part(400, 500)], { kerfMillimetres: 0 }));

      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 1000, 500]), direction: 'across', positionMillimetres: 400 },
      ]);
      expect(layout.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([400, 0, 600, 500]) },
      ]);
    });

    it('tolerates floating-point noise when checking that Parts fit', () => {
      const layout = only(
        plan([sheet(0.3, 1)], [part(0.1, 1), part(0.2, 1)], {
          kerfMillimetres: 0,
          minimumOffcutLengthMillimetres: 0,
          minimumOffcutWidthMillimetres: 0,
        }),
      );

      expect(layout.parts).toHaveLength(2);
    });

    it('does not let that tolerance fit a Part a thousandth of a millimetre too long', () => {
      const result = plan([sheet(1000, 500)], [part(1000.001, 500)]);

      expect(result.unplacedParts.map((unplaced) => unplaced.reason)).toEqual(['too-big']);
    });
  });

  describe('replaying the Cut Sequence', () => {
    const cases: { name: string; settings: Partial<SheetJobSettings> }[] = [
      { name: 'with Kerf', settings: {} },
      { name: 'with Kerf and Trim', settings: { trimMillimetres: 10 } },
      { name: 'with no Kerf', settings: { kerfMillimetres: 0 } },
    ];

    for (const { name, settings } of cases) {
      it(`yields exactly the placed Parts and the leftovers, ${name}`, () => {
        const result = plan(
          [sheet(2440, 1220)],
          [
            part(720, 560, { quantity: 4, followsGrain: false }),
            part(1200, 300, { quantity: 3 }),
            part(400, 380, { quantity: 6, followsGrain: false }),
            part(900, 120, { quantity: 5 }),
          ],
          settings,
        );

        expect(result.unplacedParts).toEqual([]);
        expect(result.layouts.length).toBeGreaterThan(1);
        expect(result.layouts.flatMap((layout) => layout.parts)).toHaveLength(18);
        for (const layout of result.layouts) {
          for (const placed of layout.parts) {
            const { lengthMillimetres: along, widthMillimetres: across } = placed.rectangle;

            expect(placed.turned ? [across, along] : [along, across]).toEqual([
              placed.lengthMillimetres,
              placed.widthMillimetres,
            ]);
          }
          const pieces = replay(
            layout,
            settings.kerfMillimetres ?? 3,
            settings.trimMillimetres ?? 0,
          );
          const expected = [
            ...layout.parts.map((placed) => placed.rectangle),
            ...layout.leftovers.map((leftover) => leftover.rectangle),
          ];

          expect(pieces.sort(byPosition)).toEqual(expected.sort(byPosition));
        }
      });
    }
  });

  describe('Trim', () => {
    it('removes the Trim from all four edges before cutting', () => {
      const layout = only(plan([sheet(2440, 1220)], [part(800, 600)], { trimMillimetres: 10 }));

      expect(describeParts(layout)).toEqual(['10,10 800x600']);
      expect(layout.cutSequence).toEqual([
        { piece: rectangle([10, 10, 2420, 1200]), direction: 'across', positionMillimetres: 810 },
        { piece: rectangle([10, 10, 800, 1200]), direction: 'along', positionMillimetres: 610 },
      ]);
      expect(layout.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([10, 613, 800, 597]) },
        { kind: 'offcut', rectangle: rectangle([813, 10, 1617, 1200]) },
      ]);
    });

    it('fits a Part that fills the Stock less the Trim exactly, with no Cut', () => {
      const layout = only(plan([sheet(1020, 520)], [part(1000, 500)], { trimMillimetres: 10 }));

      expect(describeParts(layout)).toEqual(['10,10 1000x500']);
      expect(layout.cutSequence).toEqual([]);
    });

    it('reports a Part longer or wider than the Stock less the Trim as too-big', () => {
      const result = plan([sheet(1020, 520)], [part(1000.5, 500), part(1000, 500.5)], {
        trimMillimetres: 10,
      });

      expect(result.layouts).toEqual([]);
      expect(result.unplacedParts).toEqual([
        {
          cutListEntryIndex: 0,
          lengthMillimetres: 1000.5,
          widthMillimetres: 500,
          reason: 'too-big',
        },
        {
          cutListEntryIndex: 1,
          lengthMillimetres: 1000,
          widthMillimetres: 500.5,
          reason: 'too-big',
        },
      ]);
    });
  });

  describe('Cut List entries', () => {
    it('says which Cut List entry each placed Part comes from', () => {
      const layout = only(
        plan(
          [sheet(1200, 1000)],
          [part(100, 100, { name: 'small' }), part(600, 600, { quantity: 2 })],
          { kerfMillimetres: 0 },
        ),
      );

      expect(layout.parts.map((placed) => [placed.name, placed.cutListEntryIndex])).toEqual([
        [undefined, 1],
        [undefined, 1],
        ['small', 0],
      ]);
    });
  });

  describe('turning Parts', () => {
    it('turns a Part that only fits turned', () => {
      const layout = only(
        plan([sheet(1200, 600)], [part(500, 1100, { name: 'shelf', followsGrain: false })]),
      );

      expect(layout.parts).toStrictEqual([
        {
          name: 'shelf',
          cutListEntryIndex: 0,
          lengthMillimetres: 500,
          widthMillimetres: 1100,
          turned: true,
          rectangle: rectangle([0, 0, 1100, 500]),
        },
      ]);
    });

    it('never turns a Part that Follows Grain, reporting it as too-big when it only fits turned', () => {
      const result = plan([sheet(1200, 600)], [part(500, 1100, { name: 'door' })]);

      expect(result.layouts).toEqual([]);
      expect(result.unplacedParts).toStrictEqual([
        {
          name: 'door',
          cutListEntryIndex: 0,
          lengthMillimetres: 500,
          widthMillimetres: 1100,
          reason: 'too-big',
        },
      ]);
    });

    it('turns Parts that then fill the Stock across, so that two fit on each Stock', () => {
      const result = plan(
        [sheet(1200, 800)],
        [part(800, 600, { quantity: 4, followsGrain: false })],
        { kerfMillimetres: 0 },
      );

      expect(result.layouts.map(describeParts)).toEqual([
        ['0,0 600x800 turned', '600,0 600x800 turned'],
        ['0,0 600x800 turned', '600,0 600x800 turned'],
      ]);
      expect(result.layouts[0].cutSequence).toEqual([
        { piece: rectangle([0, 0, 1200, 800]), direction: 'across', positionMillimetres: 600 },
      ]);
    });

    it('turns Parts that then fill the Stock along, so that two fit on each Stock', () => {
      const result = plan(
        [sheet(800, 1200)],
        [part(600, 800, { quantity: 4, followsGrain: false })],
        { kerfMillimetres: 0 },
      );

      expect(result.layouts.map(describeParts)).toEqual([
        ['0,0 800x600 turned', '0,600 800x600 turned'],
        ['0,0 800x600 turned', '0,600 800x600 turned'],
      ]);
    });

    it('never turns Parts that Follow Grain, even when turning them would need less Stock', () => {
      const result = plan([sheet(1200, 800)], [part(800, 600, { quantity: 4 })], {
        kerfMillimetres: 0,
      });

      expect(result.layouts.map(describeParts)).toEqual([
        ['0,0 800x600'],
        ['0,0 800x600'],
        ['0,0 800x600'],
        ['0,0 800x600'],
      ]);
    });

    it('does not turn a Part that fits the same way turned or not', () => {
      const layout = only(plan([sheet(1000, 1000)], [part(400, 400, { followsGrain: false })]));

      expect(layout.parts[0].turned).toBe(false);
    });
  });

  describe('Offcut or Waste', () => {
    const exact = { kerfMillimetres: 0 };

    it('keeps a leftover whose longer side reaches the Minimum Offcut Length as an Offcut', () => {
      const layout = only(plan([sheet(1000, 200)], [part(700, 200)], exact));

      expect(layout.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([700, 0, 300, 200]) },
      ]);
    });

    it('counts a leftover whose longer side is just below the Minimum Offcut Length as Waste', () => {
      const layout = only(plan([sheet(1000, 200)], [part(700.1, 200)], exact));

      expect(layout.leftovers.map((leftover) => leftover.kind)).toEqual(['waste']);
      expect(layout.leftovers[0].rectangle.lengthMillimetres).toBeCloseTo(299.9, 9);
    });

    it('keeps a leftover whose longer side is just above the Minimum Offcut Length', () => {
      const layout = only(plan([sheet(1000, 200)], [part(699.9, 200)], exact));

      expect(layout.leftovers.map((leftover) => leftover.kind)).toEqual(['offcut']);
    });

    it('compares the longer side with the Minimum Offcut Length when it runs across the Stock', () => {
      const atThreshold = only(plan([sheet(1000, 300)], [part(900, 300)], exact));
      const below = only(plan([sheet(1000, 299.9)], [part(900, 299.9)], exact));

      expect(atThreshold.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([900, 0, 100, 300]) },
      ]);
      expect(below.leftovers.map((leftover) => leftover.kind)).toEqual(['waste']);
    });

    it('keeps a leftover whose shorter side reaches the Minimum Offcut Width as an Offcut', () => {
      const layout = only(plan([sheet(1000, 500)], [part(1000, 400)], exact));

      expect(layout.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([0, 400, 1000, 100]) },
      ]);
    });

    it('counts a leftover whose shorter side is just below the Minimum Offcut Width as Waste', () => {
      const layout = only(plan([sheet(1000, 500)], [part(1000, 400.1)], exact));

      expect(layout.leftovers.map((leftover) => leftover.kind)).toEqual(['waste']);
    });

    it('keeps a leftover whose shorter side is just above the Minimum Offcut Width', () => {
      const layout = only(plan([sheet(1000, 500)], [part(1000, 399.9)], exact));

      expect(layout.leftovers.map((leftover) => leftover.kind)).toEqual(['offcut']);
    });

    it('compares the shorter side with the Minimum Offcut Width when it runs along the Stock', () => {
      const atThreshold = only(plan([sheet(1000, 500)], [part(900, 500)], exact));
      const below = only(plan([sheet(999.9, 500)], [part(900, 500)], exact));

      expect(atThreshold.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([900, 0, 100, 500]) },
      ]);
      expect(below.leftovers.map((leftover) => leftover.kind)).toEqual(['waste']);
    });

    it('measures a leftover after the Kerf of the Cut that frees it', () => {
      // 1000 - 697 - 3 = 300: exactly the Minimum Offcut Length.
      const layout = only(plan([sheet(1000, 200)], [part(697, 200)]));

      expect(layout.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([700, 0, 300, 200]) },
      ]);
    });
  });

  describe('Stock', () => {
    it('uses limited Stock before buying, even when a bought Stock would hold every Part', () => {
      const result = plan(
        [sheet(2440, 1220), sheet(1220, 610, 2)],
        [part(600, 600, { quantity: 4 })],
      );

      expect(stockEntries(result)).toEqual([1, 1]);
      expect(result.layouts.map(describeParts)).toEqual([
        ['0,0 600x600', '603,0 600x600'],
        ['0,0 600x600', '603,0 600x600'],
      ]);
    });

    it('moves a Part onto smaller limited Stock to free larger limited Stock rather than buy', () => {
      // The 1150 × 1150 Part goes first onto the 2000 × 1300 Stock, where the 1800 × 500 Part no
      // longer fits; it fits the 1200 × 1200 Stock instead, which frees the larger one.
      const result = plan(
        [sheet(1200, 1200, 1), sheet(2000, 1300, 1), sheet(1900, 600)],
        [part(1150, 1150), part(1800, 500)],
      );

      expect(stockEntries(result)).toEqual([0, 1]);
      expect(result.unplacedParts).toEqual([]);
    });

    it('keeps each layout on its Stock when moving it onto smaller Stock would leave another without', () => {
      // 1000 × 450 fits both limited Stock; 1500 × 100 fits only the 2000 × 500 one.
      const result = plan(
        [sheet(2000, 500, 1), sheet(1100, 1000, 1)],
        [part(1000, 450), part(1500, 100)],
      );

      expect(stockEntries(result)).toEqual([1, 0]);
      expect(result.unplacedParts).toEqual([]);
    });

    it('buys the smallest Stock that holds the Parts', () => {
      const result = plan(
        [sheet(1500, 800), sheet(1220, 610), sheet(2440, 1220)],
        [part(1000, 500)],
      );

      expect(stockEntries(result)).toEqual([1]);
    });

    it('buys a larger Stock for a Part the smaller one cannot hold', () => {
      const result = plan([sheet(1220, 610), sheet(2440, 1220)], [part(1300, 500)]);

      expect(stockEntries(result)).toEqual([1]);
    });

    it('buys Stock once the limited Stock has run out', () => {
      // Two 900 × 500 Parts do not fit together on either Stock.
      const result = plan(
        [sheet(1000, 600, 1), sheet(1200, 700)],
        [part(900, 500, { quantity: 2 })],
      );

      expect(stockEntries(result)).toEqual([0, 1]);
      expect(result.unplacedParts).toEqual([]);
    });

    it('puts a small Part on the Stock bought for a large one, rather than using a second Stock', () => {
      const result = plan(
        [sheet(2440, 1220), sheet(1000, 600, 1)],
        [part(2000, 1000), part(400, 200)],
      );

      expect(stockEntries(result)).toEqual([0]);
      expect(result.layouts[0].parts).toHaveLength(2);
    });

    it('plans what fits and reports the rest as insufficient-stock or too-big, in Cut List order', () => {
      const result = plan(
        [sheet(1000, 600, 1)],
        [part(900, 500, { name: 'side', quantity: 2 }), part(1100, 700)],
      );

      expect(result.layouts.map(describeParts)).toEqual([['0,0 900x500']]);
      expect(result.unplacedParts).toStrictEqual([
        {
          name: 'side',
          cutListEntryIndex: 0,
          lengthMillimetres: 900,
          widthMillimetres: 500,
          reason: 'insufficient-stock',
        },
        { cutListEntryIndex: 1, lengthMillimetres: 1100, widthMillimetres: 700, reason: 'too-big' },
      ]);
    });

    it('reports every Part as too-big when there is no Stock', () => {
      const result = plan([], [part(100, 100, { quantity: 2 })]);

      expect(result.layouts).toEqual([]);
      expect(result.unplacedParts.map((unplaced) => unplaced.reason)).toEqual([
        'too-big',
        'too-big',
      ]);
    });
  });

  describe('fewest Stock', () => {
    it('fits three Parts that tile the Stock exactly onto one Stock', () => {
      const result = plan([sheet(1000, 1000)], [part(600, 400), part(400, 1000), part(600, 600)], {
        kerfMillimetres: 0,
      });

      expect(result.layouts.map(describeParts)).toEqual([
        ['0,0 400x1000', '400,0 600x600', '400,600 600x400'],
      ]);
      expect(result.totals.wasteAreaSquareMillimetres).toBe(0);
    });

    it('fits eight squares with their Kerf onto one Stock', () => {
      const result = plan([sheet(2440, 1220)], [part(600, 600, { quantity: 8 })]);

      expect(result.layouts).toHaveLength(1);
      expect(result.layouts[0].parts).toHaveLength(8);
    });

    it('fits Parts of different sizes onto as few Stock as their area allows', () => {
      // 2 × 1200 × 600 + 4 × 600 × 600 fill one 2400 × 1200 Stock exactly.
      const result = plan(
        [sheet(2400, 1200)],
        [part(600, 600, { quantity: 4 }), part(1200, 600, { quantity: 2, followsGrain: false })],
        { kerfMillimetres: 0 },
      );

      expect(result.layouts).toHaveLength(1);
    });
  });

  describe('groups and totals', () => {
    it('keeps different layouts in groups of their own and totals the plan', () => {
      const result = plan([sheet(1000, 500)], [part(1000, 248.5, { name: 'shelf', quantity: 3 })]);

      expect(result.layouts.map(describeParts)).toEqual([
        ['0,0 1000x248.5', '0,251.5 1000x248.5'],
        ['0,0 1000x248.5'],
      ]);
      expect(result.groups).toEqual([
        { layout: result.layouts[0], count: 1 },
        { layout: result.layouts[1], count: 1 },
      ]);
      expect(result.totals).toEqual({
        stockUsed: [{ stockLengthMillimetres: 1000, stockWidthMillimetres: 500, count: 2 }],
        stockAreaSquareMillimetres: 1_000_000,
        // One 3 mm Kerf along the 1000 mm Length on each Stock.
        wasteAreaSquareMillimetres: 6000,
        wastePercentage: 0.6,
        offcuts: [{ lengthMillimetres: 1000, widthMillimetres: 248.5 }],
      });
    });

    it('counts layouts with the same Parts in the same places as one group', () => {
      const result = plan([sheet(1000, 500)], [part(1000, 248.5, { quantity: 4 })]);

      expect(result.groups).toEqual([{ layout: result.layouts[0], count: 2 }]);
    });

    it('groups identical layouts from different Stock entries of the same size', () => {
      const result = plan(
        [sheet(1000, 500, 1), sheet(1000, 500)],
        [part(1000, 500, { quantity: 2 })],
      );

      expect(stockEntries(result)).toEqual([0, 1]);
      expect(result.groups).toEqual([{ layout: result.layouts[0], count: 2 }]);
    });

    it('keeps apart layouts whose Parts differ only in name', () => {
      const result = plan(
        [sheet(1000, 500)],
        [part(1000, 500, { name: 'a' }), part(1000, 500, { name: 'b' })],
      );

      expect(result.groups.map((group) => group.count)).toEqual([1, 1]);
    });

    it('lists the Stock used by size, shortest first, then narrowest first', () => {
      const result = plan(
        [sheet(2000, 1000, 1), sheet(1000, 800, 1), sheet(1000, 600, 1)],
        [part(1900, 900), part(950, 750), part(950, 550)],
      );

      expect(result.totals.stockUsed).toEqual([
        { stockLengthMillimetres: 1000, stockWidthMillimetres: 600, count: 1 },
        { stockLengthMillimetres: 1000, stockWidthMillimetres: 800, count: 1 },
        { stockLengthMillimetres: 2000, stockWidthMillimetres: 1000, count: 1 },
      ]);
      expect(result.totals.stockAreaSquareMillimetres).toBe(3_400_000);
    });

    it('counts Trim, Kerf and leftovers that are not Offcuts as Waste', () => {
      // Stock 1020 × 520, Trim 10: 1000 × 500 left. Part 1000 × 450, one 3 mm Kerf along, then a
      // 1000 × 47 leftover, which is Waste. Waste = 1020 × 520 − 1000 × 450 = 80400.
      const result = plan([sheet(1020, 520)], [part(1000, 450)], { trimMillimetres: 10 });

      expect(result.layouts[0].leftovers.map((leftover) => leftover.kind)).toEqual(['waste']);
      expect(result.totals.wasteAreaSquareMillimetres).toBe(80_400);
      expect(result.totals.offcuts).toEqual([]);
    });

    it('returns an empty plan for an empty Cut List', () => {
      expect(plan([sheet(1000, 500)], [])).toEqual({
        layouts: [],
        groups: [],
        totals: {
          stockUsed: [],
          stockAreaSquareMillimetres: 0,
          wasteAreaSquareMillimetres: 0,
          wastePercentage: 0,
          offcuts: [],
        },
        unplacedParts: [],
      });
    });
  });

  it('returns the same Cutting Plan for the same input', () => {
    // Frozen, so a plan that changed its input would throw.
    const stock = Object.freeze(
      [sheet(2440, 1220), sheet(1200, 600, 2)].map((entry) => Object.freeze(entry)),
    );
    const cutList = Object.freeze(
      [
        part(720, 560, { quantity: 4, followsGrain: false }),
        part(1200, 300, { quantity: 3, name: 'rail' }),
        part(400, 380, { quantity: 6, followsGrain: false }),
      ].map((entry) => Object.freeze(entry)),
    );

    expect(plan(stock, cutList)).toEqual(plan(stock, cutList));
  });

  describe('the Largest Offcut Strategy', () => {
    const largestOffcut: Partial<SheetJobSettings> = {
      kerfMillimetres: 0,
      strategy: 'largest-offcut',
    };

    function largestOffcutArea(result: SheetCuttingPlan): number {
      return Math.max(
        ...result.totals.offcuts.map(
          (offcut) => offcut.lengthMillimetres * offcut.widthMillimetres,
        ),
      );
    }

    it('keeps a larger Offcut than Fewest Stock on the same Stock', () => {
      // One 900 × 900 Part. On the 1000 × 1000 Stock the largest Offcut is 100 × 1000; on the
      // 2000 × 1000 one, 1100 × 1000.
      const stock = [sheet(1000, 1000), sheet(2000, 1000)];
      const cutList = [part(900, 900)];

      const fewestStock = plan(stock, cutList, { ...largestOffcut, strategy: 'fewest-stock' });
      const result = plan(stock, cutList, largestOffcut);

      expect(stockEntries(fewestStock)).toEqual([0]);
      expect(largestOffcutArea(fewestStock)).toBe(100_000);
      expect(stockEntries(result)).toEqual([1]);
      expect(only(result).leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([0, 900, 900, 100]) },
        { kind: 'offcut', rectangle: rectangle([900, 0, 1100, 1000]) },
      ]);
    });

    it.each([
      ['on hand', 2],
      ['to buy', undefined],
    ])(
      'never uses one more Stock %s to keep a larger Offcut',
      (_, quantity: number | undefined) => {
        // The 700 × 700 Part cut free along first leaves a 1000 × 300 strip that holds the
        // 1000 × 300 Part: one Stock, whose largest Offcut is 300 × 700. Cut free across first, the
        // strip is 300 × 1000 and the second Part needs a Stock of its own, with a 1000 × 700 Offcut.
        const result = plan(
          [sheet(1000, 1000, quantity)],
          [part(700, 700), part(1000, 300)],
          largestOffcut,
        );

        expect(result.layouts.map(describeParts)).toEqual([['0,0 700x700', '0,700 1000x300']]);
        expect(result.layouts[0].leftovers).toEqual([
          { kind: 'offcut', rectangle: rectangle([700, 0, 300, 700]) },
        ]);
      },
    );

    it('uses the Stock on hand before Stock to buy, even when a bought Stock keeps a larger Offcut', () => {
      const result = plan(
        [sheet(2440, 1220), sheet(1000, 600, 1)],
        [part(900, 500)],
        largestOffcut,
      );

      expect(stockEntries(result)).toEqual([1]);
    });

    it('swaps the Stock of two layouts when that keeps a larger Offcut', () => {
      // No Stock holds both Parts. The 1200 × 900 Part on the 2000 × 1000 Stock keeps 800 × 1000;
      // the 900 × 900 one there keeps 1100 × 1000, with the larger Part on the 1500 × 1000 Stock.
      const result = plan(
        [sheet(1000, 1000, 1), sheet(1500, 1000, 1), sheet(2000, 1000, 1)],
        [part(1200, 900), part(900, 900)],
        largestOffcut,
      );

      expect(result.layouts.map(describeParts)).toEqual([['0,0 1200x900'], ['0,0 900x900']]);
      expect(stockEntries(result)).toEqual([1, 2]);
      expect(largestOffcutArea(result)).toBe(1_100_000);
    });

    it('swaps no Stock when one of the two layouts would not fit, keeping to the quantity on hand', () => {
      // Only the 2000 × 1000 Stock holds the 1600 × 900 Part, so the two layouts cannot swap, and
      // the 900 × 900 Part stays on the 1500 × 1000 Stock, though it would keep more on a second
      // 2000 × 1000 one.
      const result = plan(
        [sheet(1500, 1000, 1), sheet(2000, 1000, 1)],
        [part(1600, 900), part(900, 900)],
        largestOffcut,
      );

      expect(result.layouts.map(describeParts)).toEqual([['0,0 1600x900'], ['0,0 900x900']]);
      expect(stockEntries(result)).toEqual([1, 0]);
    });

    it.each(['largest-offcut', 'fewest-stock'] as const)(
      'cuts the Parts of each Stock free in the order that keeps the larger Offcuts, with %s',
      (strategy) => {
        // Each Part needs a Stock of its own, so both Strategies use the same Stock. The 600 × 900
        // Part keeps 400 × 1000 cut free across first (else 400 × 900); the 900 × 650 one keeps
        // 1000 × 350 cut free along first (else 900 × 350). Cutting both the same way gives up one.
        const result = plan([sheet(1000, 1000, 2)], [part(600, 900), part(900, 650)], {
          ...largestOffcut,
          strategy,
        });

        expect(result.layouts.map(describeParts)).toEqual([['0,0 900x650'], ['0,0 600x900']]);
        expect(result.layouts.map((layout) => layout.cutSequence[0].direction)).toEqual([
          'along',
          'across',
        ]);
        expect(result.totals.offcuts).toEqual([
          { lengthMillimetres: 100, widthMillimetres: 650 },
          { lengthMillimetres: 1000, widthMillimetres: 350 },
          { lengthMillimetres: 600, widthMillimetres: 100 },
          { lengthMillimetres: 400, widthMillimetres: 1000 },
        ]);
      },
    );

    it.each([
      // 250 × 200 left: shorter than the 300 mm Minimum Offcut Length.
      ['Length', sheet(1250, 200), part(1000, 200)],
      // 1000 × 50 left: narrower than the 100 mm Minimum Offcut Width.
      ['Width', sheet(1000, 550), part(1000, 500)],
    ])(
      'does not count a leftover below the Minimum Offcut %s as an Offcut, so takes the smaller Stock',
      (_, larger, cut) => {
        const smaller = sheet(cut.lengthMillimetres, cut.widthMillimetres);

        const result = plan([smaller, larger], [cut], largestOffcut);

        expect(stockEntries(result)).toEqual([0]);
        expect(only(result).leftovers).toEqual([]);
      },
    );

    it('keeps the Length of a Part that Follows Grain along the grain, even when turning it keeps a larger Offcut', () => {
      // Turned, the 600 × 300 Part fills the Width and leaves 700 × 600; along the grain, at best
      // 1000 × 300.
      const free = only(
        plan([sheet(1000, 600)], [part(600, 300, { followsGrain: false })], largestOffcut),
      );
      const withGrain = only(plan([sheet(1000, 600)], [part(600, 300)], largestOffcut));

      expect(describeParts(free)).toEqual(['0,0 300x600 turned']);
      expect(describeParts(withGrain)).toEqual(['0,0 600x300']);
      expect(withGrain.leftovers).toEqual([
        { kind: 'offcut', rectangle: rectangle([600, 0, 400, 300]) },
        { kind: 'offcut', rectangle: rectangle([0, 300, 1000, 300]) },
      ]);
    });

    it('places every Part that can be placed, even when leaving one out keeps a larger Offcut', () => {
      // Cutting the 700 × 700 Part free across first keeps a 300 × 1000 Offcut but leaves no room
      // for the 1000 × 300 Part on the only Stock.
      const result = plan(
        [sheet(1000, 1000, 1)],
        [part(700, 700), part(1000, 300), part(1100, 100)],
        largestOffcut,
      );

      expect(result.layouts.map(describeParts)).toEqual([['0,0 700x700', '0,700 1000x300']]);
      expect(result.unplacedParts).toEqual([
        { cutListEntryIndex: 2, lengthMillimetres: 1100, widthMillimetres: 100, reason: 'too-big' },
      ]);
    });

    it('returns the same Cutting Plan for the same input', () => {
      const stock = Object.freeze(
        [sheet(2440, 1220), sheet(1200, 600, 2)].map((entry) => Object.freeze(entry)),
      );
      const cutList = Object.freeze(
        [
          part(720, 560, { quantity: 4, followsGrain: false }),
          part(1200, 300, { quantity: 3, name: 'rail' }),
          part(400, 380, { quantity: 6, followsGrain: false }),
        ].map((entry) => Object.freeze(entry)),
      );

      expect(plan(stock, cutList, largestOffcut)).toEqual(plan(stock, cutList, largestOffcut));
    });
  });
});

describe('planSheetCuts with Simplest Cutting', () => {
  const simplest = { strategy: 'simplest-cutting' } as const;
  const exact = { ...simplest, kerfMillimetres: 0 };

  /**
   * Four Parts that tile a 1000 × 1000 Stock exactly, but only with a piece holding two Parts: the
   * 400 × 1000 Part across one end, the 600 × 500 Part beside it, and two 300 × 500 Parts side by
   * side in the 600 × 500 piece left.
   */
  const tiledOnlyByStacking = [
    part(400, 1000),
    part(600, 500),
    part(300, 500, { quantity: 2 }),
  ] as const;

  it('cuts a Strip, cuts it across into pieces, and frees a Part narrower than its Strip', () => {
    // A Strip 600 across the Stock holds the 600 × 300 Part; the 300 × 200 Part's piece is
    // 600 long, so one more Cut across frees it: 3 Cuts. Strips along would keep a 1000 × 200
    // Offcut, where this keeps none, but take 4 Cuts.
    const layout = only(
      plan([sheet(1000, 500)], [part(600, 300), part(300, 200)], {
        ...exact,
        minimumOffcutLengthMillimetres: 600,
      }),
    );

    expect(layout).toEqual({
      stockEntryIndex: 0,
      stockLengthMillimetres: 1000,
      stockWidthMillimetres: 500,
      parts: [
        {
          cutListEntryIndex: 0,
          lengthMillimetres: 600,
          widthMillimetres: 300,
          turned: false,
          rectangle: rectangle([0, 0, 600, 300]),
        },
        {
          cutListEntryIndex: 1,
          lengthMillimetres: 300,
          widthMillimetres: 200,
          turned: false,
          rectangle: rectangle([0, 300, 300, 200]),
        },
      ],
      cutSequence: [
        { piece: rectangle([0, 0, 1000, 500]), direction: 'across', positionMillimetres: 600 },
        { piece: rectangle([0, 0, 600, 500]), direction: 'along', positionMillimetres: 300 },
        { piece: rectangle([0, 300, 600, 200]), direction: 'across', positionMillimetres: 300 },
      ],
      leftovers: [
        { kind: 'waste', rectangle: rectangle([300, 300, 300, 200]) },
        { kind: 'waste', rectangle: rectangle([600, 0, 400, 500]) },
      ],
    });
    // The layout above, worked by hand, is the one the three-stage check must accept.
    expect(cutInThreeStages(layout, { kerf: 0, trim: 0 })).toBe(true);
  });

  it('starts Strips with the deepest Parts, so that shallower ones fit into them', () => {
    // In Cut List order the 850 × 250 Part would start a Strip too shallow for the 100 × 300 one,
    // and with the 1000 × 200 one beside it, no depth would be left for a third Strip. The
    // 100 × 300 Part starts the first Strip, but its longer piece is cut first.
    const layout = only(
      plan([sheet(1000, 500)], [part(850, 250), part(1000, 200), part(100, 300)], exact),
    );

    expect(describeParts(layout)).toEqual(['0,0 850x250', '850,0 100x300', '0,300 1000x200']);
  });

  it('runs the Strips of each Stock whichever way suits that Stock', () => {
    // The 600 × 500 Part fits only the first Stock, with the two 400 × 250 in Strips across it; the
    // 500 × 600 Part only the second, with the two 250 × 400 in Strips along it.
    const result = plan(
      [sheet(1000, 500, 1), sheet(500, 1000, 1)],
      [
        part(600, 500),
        part(400, 250, { quantity: 2 }),
        part(500, 600),
        part(250, 400, { quantity: 2 }),
      ],
      exact,
    );

    expect(result.unplacedParts).toEqual([]);
    expect(stockEntries(result)).toEqual([0, 1]);
    expect(result.layouts.map((layout) => layout.cutSequence[0].direction)).toEqual([
      'across',
      'along',
    ]);
  });

  it('runs the Strips along when both ways keep the same Offcuts', () => {
    const layout = only(plan([sheet(1000, 1000)], [part(500, 500)], exact));

    expect(layout.cutSequence).toEqual([
      { piece: rectangle([0, 0, 1000, 1000]), direction: 'along', positionMillimetres: 500 },
      { piece: rectangle([0, 0, 1000, 500]), direction: 'across', positionMillimetres: 500 },
    ]);
  });

  it('loses one Kerf between Strips and between the pieces of a Strip, none at a filled edge', () => {
    const strips = only(plan([sheet(1000, 500)], [part(1000, 248.5, { quantity: 2 })], simplest));
    const pieces = only(plan([sheet(1000, 500)], [part(498.5, 500, { quantity: 2 })], simplest));

    expect(describeParts(strips)).toEqual(['0,0 1000x248.5', '0,251.5 1000x248.5']);
    expect(strips.cutSequence).toEqual([
      { piece: rectangle([0, 0, 1000, 500]), direction: 'along', positionMillimetres: 248.5 },
    ]);
    expect(strips.leftovers).toEqual([]);
    expect(describeParts(pieces)).toEqual(['0,0 498.5x500', '501.5,0 498.5x500']);
    expect(pieces.leftovers).toEqual([]);
  });

  it('needs a second Stock when the Kerf between two Strips does not fit', () => {
    const result = plan([sheet(1000, 500)], [part(1000, 249, { quantity: 2 })], simplest);

    expect(result.layouts.map(describeParts)).toEqual([['0,0 1000x249'], ['0,0 1000x249']]);
  });

  it.each([
    {
      strips: 'across',
      stock: sheet(1000, 500),
      cutList: [part(600, 500), part(400, 250, { quantity: 2 })],
      cuts: [
        { piece: rectangle([0, 0, 1000, 500]), direction: 'across', positionMillimetres: 600 },
        { piece: rectangle([600, 0, 400, 500]), direction: 'along', positionMillimetres: 250 },
      ],
    },
    {
      strips: 'along',
      stock: sheet(500, 1000),
      cutList: [part(500, 600), part(250, 400, { quantity: 2 })],
      cuts: [
        { piece: rectangle([0, 0, 500, 1000]), direction: 'along', positionMillimetres: 600 },
        { piece: rectangle([0, 600, 500, 400]), direction: 'across', positionMillimetres: 250 },
      ],
    },
  ])('runs the Strips $strips the Stock when that saves a Stock', ({ stock, cutList, cuts }) => {
    // Strips the other way hold the large Part and one small one; the second small one would need
    // a second Stock.
    const result = plan([stock], cutList, exact);

    expect(result.layouts).toHaveLength(1);
    expect(result.layouts[0].cutSequence).toEqual(cuts);
  });

  it('may use more Stock than Fewest Stock to cut only in Strips, pieces and freeing Cuts', () => {
    const simplestPlan = plan([sheet(1000, 1000)], tiledOnlyByStacking, exact);
    const fewestPlan = plan([sheet(1000, 1000)], tiledOnlyByStacking, { kerfMillimetres: 0 });

    expect(fewestPlan.layouts).toHaveLength(1);
    expect(simplestPlan.layouts).toHaveLength(2);
    expect(simplestPlan.unplacedParts).toEqual([]);
    expect(simplestPlan.layouts.flatMap((layout) => layout.parts)).toHaveLength(4);
  });

  it('turns Parts free to turn, and never those that Follow Grain', () => {
    const free = plan(
      [sheet(1200, 800)],
      [part(800, 600, { quantity: 4, followsGrain: false })],
      exact,
    );
    const grain = plan([sheet(1200, 800)], [part(800, 600, { quantity: 4 })], exact);

    expect(free.layouts.map(describeParts)).toEqual([
      ['0,0 600x800 turned', '600,0 600x800 turned'],
      ['0,0 600x800 turned', '600,0 600x800 turned'],
    ]);
    expect(grain.layouts.map(describeParts)).toEqual([
      ['0,0 800x600'],
      ['0,0 800x600'],
      ['0,0 800x600'],
      ['0,0 800x600'],
    ]);
  });

  it('turns a Part that only fits turned', () => {
    const layout = only(
      plan([sheet(1200, 600)], [part(500, 1100, { followsGrain: false })], simplest),
    );

    expect(describeParts(layout)).toEqual(['0,0 1100x500 turned']);
  });

  it('takes the plan with fewer Cuts between plans with the same Stock, even on a larger Stock', () => {
    // On the 1000 × 600 Stock both Parts fill one Strip: 2 Cuts. On the 1100 × 500 Stock, Fewest
    // Stock's choice for its smaller area, the Strip leaves 100 mm over: 3 Cuts.
    const stock = [sheet(1100, 500), sheet(1000, 600)];
    const cutList = [part(500, 300, { quantity: 2 })];

    const simplestPlan = plan(stock, cutList, exact);

    expect(stockEntries(simplestPlan)).toEqual([1]);
    expect(simplestPlan.layouts[0].cutSequence).toHaveLength(2);
    expect(stockEntries(plan(stock, cutList, { kerfMillimetres: 0 }))).toEqual([0]);
  });

  it('then buys the smallest Stock, as Fewest Stock does', () => {
    const result = plan([sheet(2440, 1220), sheet(1220, 610)], [part(1000, 500)], simplest);

    expect(stockEntries(result)).toEqual([1]);
  });

  it('keeps the Parts of a Stock together when a smaller Stock holds only some of them', () => {
    const result = plan(
      [sheet(2440, 1220), sheet(1220, 610)],
      [part(1000, 500, { quantity: 2 })],
      simplest,
    );

    // One Strip 1000 across the Stock holds both, keeping a 1437 × 1220 Offcut beside it.
    expect(stockEntries(result)).toEqual([0]);
    expect(describeParts(only(result))).toEqual(['0,0 1000x500', '0,503 1000x500']);
  });

  it('then keeps the larger Offcut, as Fewest Stock does', () => {
    // Strips along leave a 2440 × 617 Offcut; Strips across a larger 1637 × 1220 one.
    const layout = only(plan([sheet(2440, 1220)], [part(800, 600)], simplest));

    expect(layout.cutSequence).toEqual([
      { piece: rectangle([0, 0, 2440, 1220]), direction: 'across', positionMillimetres: 800 },
      { piece: rectangle([0, 0, 800, 1220]), direction: 'along', positionMillimetres: 600 },
    ]);
  });

  describe('ordering the Cut Sequence by stage', () => {
    it('cuts every Strip, then across the Strips, then frees the Parts, a measurement at a time', () => {
      // Strips along an 800 × 600 Stock: X (100 × 300) starts a 300 Strip that Z (600 × 280)
      // joins; V (600 × 260) starts a 260 Strip that W (150 × 200) joins; U (800 × 40) fills the
      // 40 left. Strips across would leave no room for W and X. Each Strip is cut across its
      // longest piece first, so both Strips are cut at 600 one after the other, then at 150 and
      // 100; Z and W are freed last, at 280 and 200.
      const layout = only(
        plan(
          [sheet(800, 600)],
          [part(100, 300), part(600, 280), part(600, 260), part(150, 200), part(800, 40)],
          exact,
        ),
      );

      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 800, 600]), direction: 'along', positionMillimetres: 300 },
        { piece: rectangle([0, 300, 800, 300]), direction: 'along', positionMillimetres: 560 },
        { piece: rectangle([0, 0, 800, 300]), direction: 'across', positionMillimetres: 600 },
        { piece: rectangle([0, 300, 800, 260]), direction: 'across', positionMillimetres: 600 },
        { piece: rectangle([600, 300, 200, 260]), direction: 'across', positionMillimetres: 750 },
        { piece: rectangle([600, 0, 200, 300]), direction: 'across', positionMillimetres: 700 },
        { piece: rectangle([0, 0, 600, 300]), direction: 'along', positionMillimetres: 280 },
        { piece: rectangle([600, 300, 150, 260]), direction: 'along', positionMillimetres: 500 },
      ]);
      expect(describeParts(layout)).toEqual([
        '0,0 600x280',
        '600,0 100x300',
        '0,300 600x260',
        '600,300 150x200',
        '0,560 800x40',
      ]);
      expect(replay(layout, 0, 0).sort(byPosition)).toEqual(
        [...layout.parts, ...layout.leftovers].map((piece) => piece.rectangle).sort(byPosition),
      );
    });

    it('makes the Cuts of each stage at the same measurement one after the other, with Kerf', () => {
      // Strips along a 1000 × 700 Stock, Kerf 3: each 500 × 300 Part starts a 300 Strip, and a
      // 400 × 250 Part joins each (500 + 3 + 400 = 903). The 1000 × 94 Part fills the 94 left
      // (700 − 300 − 3 − 300 − 3). Strips across would leave no room for the 400 × 250 Parts.
      // Piece by piece the two Strips would be cut in turn; by stage both Strips come first, at
      // 300, then both Cuts at 500, both at 400, and both freeing Cuts at 250.
      const layout = only(
        plan(
          [sheet(1000, 700)],
          [part(500, 300, { quantity: 2 }), part(400, 250, { quantity: 2 }), part(1000, 94)],
          simplest,
        ),
      );

      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 1000, 700]), direction: 'along', positionMillimetres: 300 },
        { piece: rectangle([0, 303, 1000, 397]), direction: 'along', positionMillimetres: 603 },
        { piece: rectangle([0, 0, 1000, 300]), direction: 'across', positionMillimetres: 500 },
        { piece: rectangle([0, 303, 1000, 300]), direction: 'across', positionMillimetres: 500 },
        { piece: rectangle([503, 0, 497, 300]), direction: 'across', positionMillimetres: 903 },
        { piece: rectangle([503, 303, 497, 300]), direction: 'across', positionMillimetres: 903 },
        { piece: rectangle([503, 0, 400, 300]), direction: 'along', positionMillimetres: 250 },
        { piece: rectangle([503, 303, 400, 300]), direction: 'along', positionMillimetres: 553 },
      ]);
      expect(describeParts(layout)).toEqual([
        '0,0 500x300',
        '503,0 400x250',
        '0,303 500x300',
        '503,303 400x250',
        '0,606 1000x94',
      ]);
      expect(replay(layout, 3, 0).sort(byPosition)).toEqual(
        [...layout.parts, ...layout.leftovers].map((piece) => piece.rectangle).sort(byPosition),
      );
    });

    it('cuts the deepest Strip first, even when a shallower one was started before it', () => {
      // The 800 × 600 Part starts a 600 Strip; the 900 × 500 Part, too long to lie along, starts a
      // 900 Strip turned. Strips across need as many Cuts and keep the same Offcut, so the Strips
      // run along, the 900 one first, and the 600 one is what is left.
      const layout = only(
        plan([sheet(800, 1500)], [part(800, 600), part(900, 500, { followsGrain: false })], exact),
      );

      expect(layout.cutSequence).toEqual([
        { piece: rectangle([0, 0, 800, 1500]), direction: 'along', positionMillimetres: 900 },
        { piece: rectangle([0, 0, 800, 900]), direction: 'across', positionMillimetres: 500 },
      ]);
      expect(describeParts(layout)).toEqual(['0,0 500x900 turned', '0,900 800x600']);
    });

    it('tells a Cut Sequence ordered by stage and measurement from one that is not', () => {
      const strip = (measurement: number): StagedCut => ({ stage: 'strip', measurement });
      const acrossStrip = (measurement: number): StagedCut => ({
        stage: 'across-strip',
        measurement,
      });
      const freeing = (measurement: number): StagedCut => ({ stage: 'freeing', measurement });

      expect(
        orderedByStage([strip(300), strip(300), strip(200), acrossStrip(600), freeing(100)]),
      ).toBe(true);
      expect(orderedByStage([strip(300), acrossStrip(600), strip(200)])).toBe(false);
      expect(orderedByStage([strip(300), strip(200), strip(300)])).toBe(false);
      expect(orderedByStage([strip(300), freeing(100), acrossStrip(600)])).toBe(false);
      expect(orderedByStage([acrossStrip(600), acrossStrip(100), acrossStrip(600)])).toBe(false);
      expect(orderedByStage([freeing(280), freeing(200), freeing(280)])).toBe(false);
    });

    it.each(['fewest-stock', 'largest-offcut'] as const)(
      'leaves the Cut Sequence of %s piece by piece, not by stage',
      (strategy) => {
        // The 600 × 300 Part is cut out of a corner, across at 600 then along at 300; the
        // 400 × 200 Part out of the piece below it, across at 400, before the two 400 × 250 Parts
        // are parted along at 250 in the piece the first Cut left. By stage, that last Cut would
        // come before the one at 400.
        const layout = only(
          plan(
            [sheet(1000, 500)],
            [part(600, 300), part(400, 250, { quantity: 2 }), part(400, 200)],
            { kerfMillimetres: 0, strategy },
          ),
        );

        expect(layout.cutSequence).toEqual([
          { piece: rectangle([0, 0, 1000, 500]), direction: 'across', positionMillimetres: 600 },
          { piece: rectangle([0, 0, 600, 500]), direction: 'along', positionMillimetres: 300 },
          { piece: rectangle([0, 300, 600, 200]), direction: 'across', positionMillimetres: 400 },
          { piece: rectangle([600, 0, 400, 500]), direction: 'along', positionMillimetres: 250 },
        ]);
      },
    );
  });

  describe('replaying the Cut Sequence', () => {
    const cases: { name: string; settings: Partial<SheetJobSettings> }[] = [
      { name: 'with Kerf', settings: simplest },
      { name: 'with Kerf and Trim', settings: { ...simplest, trimMillimetres: 10 } },
      { name: 'with no Kerf', settings: exact },
    ];

    for (const { name, settings } of cases) {
      it(`yields the placed Parts and the leftovers in Strips, pieces and freeing Cuts, ${name}`, () => {
        const waste = { kerf: settings.kerfMillimetres ?? 3, trim: settings.trimMillimetres ?? 0 };
        const result = plan(
          [sheet(2440, 1220)],
          [
            part(720, 560, { quantity: 4, followsGrain: false }),
            part(1200, 300, { quantity: 3 }),
            part(400, 380, { quantity: 6, followsGrain: false }),
            part(900, 120, { quantity: 5 }),
          ],
          settings,
        );

        expect(result.unplacedParts).toEqual([]);
        expect(result.layouts.flatMap((layout) => layout.parts)).toHaveLength(18);
        for (const layout of result.layouts) {
          for (const placed of layout.parts) {
            const { lengthMillimetres: along, widthMillimetres: across } = placed.rectangle;

            expect(placed.turned ? [across, along] : [along, across]).toEqual([
              placed.lengthMillimetres,
              placed.widthMillimetres,
            ]);
          }
          const expected = [
            ...layout.parts.map((placed) => placed.rectangle),
            ...layout.leftovers.map((leftover) => leftover.rectangle),
          ];

          expect(replay(layout, waste.kerf, waste.trim).sort(byPosition)).toEqual(
            expected.sort(byPosition),
          );
          expect(cutInThreeStages(layout, waste)).toBe(true);
          expect(
            (['along', 'across'] as const).some((strips) => {
              const staged = cutStages(layout, strips, waste);
              return staged !== undefined && orderedByStage(staged);
            }),
          ).toBe(true);
        }
      });
    }

    it('tells a plan that needs a piece holding two Parts from one in three stages', () => {
      const fewestLayout = only(
        plan([sheet(1000, 1000)], tiledOnlyByStacking, { kerfMillimetres: 0 }),
      );

      expect(cutInThreeStages(fewestLayout, { kerf: 0, trim: 0 })).toBe(false);
    });
  });

  describe('rules every Strategy keeps', () => {
    it('plans what fits and reports the rest as insufficient-stock or too-big, in Cut List order', () => {
      const result = plan(
        [sheet(1000, 600, 1)],
        [part(900, 500, { name: 'side', quantity: 2 }), part(1100, 700)],
        simplest,
      );

      expect(result.layouts.map(describeParts)).toEqual([['0,0 900x500']]);
      expect(result.unplacedParts).toStrictEqual([
        {
          name: 'side',
          cutListEntryIndex: 0,
          lengthMillimetres: 900,
          widthMillimetres: 500,
          reason: 'insufficient-stock',
        },
        { cutListEntryIndex: 1, lengthMillimetres: 1100, widthMillimetres: 700, reason: 'too-big' },
      ]);
    });

    it('reports every Part as too-big when there is no Stock', () => {
      const result = plan([], [part(100, 100, { quantity: 2 })], simplest);

      expect(result.layouts).toEqual([]);
      expect(result.unplacedParts.map((unplaced) => unplaced.reason)).toEqual([
        'too-big',
        'too-big',
      ]);
    });

    it('uses limited Stock before buying, even when a bought Stock would hold every Part', () => {
      const result = plan(
        [sheet(2440, 1220), sheet(1220, 610, 2)],
        [part(600, 600, { quantity: 4 })],
        simplest,
      );

      expect(stockEntries(result)).toEqual([1, 1]);
      expect(result.layouts.map(describeParts)).toEqual([
        ['0,0 600x600', '603,0 600x600'],
        ['0,0 600x600', '603,0 600x600'],
      ]);
    });

    it('moves the Parts of a Stock onto smaller limited Stock rather than buy', () => {
      // The 1150 × 1150 Part goes first onto the larger limited Stock, where the 1800 × 500 Part
      // does not fit beside it; it fits the 1200 × 1200 Stock instead, which frees the larger one.
      const result = plan(
        [sheet(1200, 1200, 1), sheet(2000, 1300, 1), sheet(1900, 600)],
        [part(1150, 1150), part(1800, 500)],
        simplest,
      );

      expect(stockEntries(result)).toEqual([0, 1]);
      expect(result.unplacedParts).toEqual([]);
    });

    it('returns an empty plan for an empty Cut List', () => {
      expect(plan([sheet(1000, 500)], [], simplest)).toEqual({
        layouts: [],
        groups: [],
        totals: {
          stockUsed: [],
          stockAreaSquareMillimetres: 0,
          wasteAreaSquareMillimetres: 0,
          wastePercentage: 0,
          offcuts: [],
        },
        unplacedParts: [],
      });
    });

    it('returns the same Cutting Plan for the same input', () => {
      // Frozen, so a plan that changed its input would throw.
      const stock = Object.freeze(
        [sheet(2440, 1220), sheet(1200, 600, 2)].map((entry) => Object.freeze(entry)),
      );
      const cutList = Object.freeze(
        [
          part(720, 560, { quantity: 4, followsGrain: false }),
          part(1200, 300, { quantity: 3, name: 'rail' }),
          part(400, 380, { quantity: 6, followsGrain: false }),
        ].map((entry) => Object.freeze(entry)),
      );

      expect(plan(stock, cutList, simplest)).toEqual(plan(stock, cutList, simplest));
    });
  });
});

describe('isSheetStrategyId', () => {
  it.each(['fewest-stock', 'largest-offcut', 'simplest-cutting'])(
    'accepts the Sheet Strategy %j',
    (value) => {
      expect(isSheetStrategyId(value)).toBe(true);
    },
  );

  it.each(['', 'toString', 'constructor'])('rejects %j', (value) => {
    expect(isSheetStrategyId(value)).toBe(false);
  });
});
