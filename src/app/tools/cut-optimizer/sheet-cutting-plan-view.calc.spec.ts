import type {
  PlacedSheetPart,
  SheetCutListEntry,
  SheetCutOptimizerInput,
  SheetLayout,
  SheetLeftover,
  UnplacedSheetPart,
} from './sheet-cutting.calc';
import {
  cutSteps,
  groupUnplacedSheetParts,
  layoutParts,
  layoutWasteArea,
  largestUsableSize,
  numberedCuts,
  partKey,
  showPercentage,
} from './sheet-cutting-plan-view.calc';

function placed(
  cutListEntryIndex: number,
  [x, y, length, width]: readonly [number, number, number, number],
  more: Partial<PlacedSheetPart> = {},
): PlacedSheetPart {
  return {
    cutListEntryIndex,
    lengthMillimetres: length,
    widthMillimetres: width,
    turned: false,
    rectangle: {
      xMillimetres: x,
      yMillimetres: y,
      lengthMillimetres: length,
      widthMillimetres: width,
    },
    ...more,
  };
}

function leftover(
  kind: SheetLeftover['kind'],
  [x, y, length, width]: readonly [number, number, number, number],
): SheetLeftover {
  return {
    kind,
    rectangle: {
      xMillimetres: x,
      yMillimetres: y,
      lengthMillimetres: length,
      widthMillimetres: width,
    },
  };
}

function layout(more: Partial<SheetLayout>): SheetLayout {
  return {
    stockEntryIndex: 0,
    stockLengthMillimetres: 1000,
    stockWidthMillimetres: 500,
    parts: [],
    cutSequence: [],
    leftovers: [],
    ...more,
  };
}

function entry(
  lengthMillimetres: number,
  widthMillimetres: number,
  more: Partial<SheetCutListEntry> = {},
): SheetCutListEntry {
  return { lengthMillimetres, widthMillimetres, quantity: 1, followsGrain: false, ...more };
}

function input(
  stock: readonly (readonly [number, number])[],
  cutList: readonly SheetCutListEntry[],
  trimMillimetres = 0,
): SheetCutOptimizerInput {
  return {
    stock: stock.map(([lengthMillimetres, widthMillimetres]) => ({
      lengthMillimetres,
      widthMillimetres,
    })),
    cutList,
    settings: {
      kerfMillimetres: 3,
      trimMillimetres,
      minimumOffcutLengthMillimetres: 300,
      minimumOffcutWidthMillimetres: 200,
      strategy: 'fewest-stock',
    },
  };
}

/** An Unplaced Part as the engine reports it: `[length, width]` or `[length, width, name]`. */
function unplaced(
  cutListEntryIndex: number,
  reason: UnplacedSheetPart['reason'],
  [length, width, name]: readonly [number, number, string?],
): UnplacedSheetPart {
  return {
    ...(name === undefined ? {} : { name }),
    cutListEntryIndex,
    lengthMillimetres: length,
    widthMillimetres: width,
    reason,
  };
}

describe('partKey', () => {
  it.each([
    [0, 'A'],
    [1, 'B'],
    [25, 'Z'],
    [26, 'AA'],
    [27, 'AB'],
    [51, 'AZ'],
    [52, 'BA'],
    [701, 'ZZ'],
    [702, 'AAA'],
  ])('letters Cut List entry %i as %s', (index, key) => {
    expect(partKey(index)).toBe(key);
  });
});

describe('layoutParts', () => {
  it('counts the Parts of each Cut List entry once, in Cut List order, with how many are turned', () => {
    const parts = layoutParts(
      layout({
        parts: [
          placed(2, [0, 0, 400, 300], { name: 'shelf', turned: true }),
          placed(0, [400, 0, 100, 100]),
          placed(2, [0, 300, 400, 300], { name: 'shelf' }),
          placed(2, [500, 0, 400, 300], { name: 'shelf', turned: true }),
        ],
      }),
    );

    expect(parts).toEqual([
      {
        cutListEntryIndex: 0,
        lengthMillimetres: 100,
        widthMillimetres: 100,
        count: 1,
        turnedCount: 0,
      },
      {
        cutListEntryIndex: 2,
        name: 'shelf',
        lengthMillimetres: 400,
        widthMillimetres: 300,
        count: 3,
        turnedCount: 2,
      },
    ]);
  });

  it('lists nothing for a layout with no Parts', () => {
    expect(layoutParts(layout({}))).toEqual([]);
  });
});

describe('layoutWasteArea', () => {
  it('is the Stock area less the Parts and the Offcuts: leftover Waste, Trim and Kerf', () => {
    // 1000 × 500 = 500 000; Parts 400 × 300 + 200 × 100 = 140 000; Offcut 500 × 400 = 200 000.
    const area = layoutWasteArea(
      layout({
        parts: [placed(0, [10, 10, 400, 300]), placed(1, [10, 313, 200, 100])],
        leftovers: [leftover('offcut', [413, 10, 500, 400]), leftover('waste', [10, 416, 400, 74])],
      }),
    );

    expect(area).toBe(160_000);
  });

  it('is zero when one Part fills the whole Stock', () => {
    expect(layoutWasteArea(layout({ parts: [placed(0, [0, 0, 1000, 500])] }))).toBe(0);
  });
});

describe('largestUsableSize', () => {
  it('is the longest Length and the widest Width any Stock leaves once trimmed on every edge', () => {
    expect(
      largestUsableSize(
        input(
          [
            [2440, 600],
            [1220, 1220],
          ],
          [],
          10,
        ),
      ),
    ).toEqual({ lengthMillimetres: 2420, widthMillimetres: 1200 });
  });

  it('is never below zero when the Trim takes the whole Stock', () => {
    expect(largestUsableSize(input([[100, 50]], [], 30))).toEqual({
      lengthMillimetres: 40,
      widthMillimetres: 0,
    });
  });
});

describe('groupUnplacedSheetParts', () => {
  const stock = [[2440, 1220]] as const;

  it('says a Part free to turn is too big even turned', () => {
    expect(
      groupUnplacedSheetParts(
        [unplaced(0, 'too-big', [2500, 1250, 'panel'])],
        input(stock, [entry(2500, 1250, { name: 'panel' })]),
      ),
    ).toEqual([
      {
        reason: 'too-big',
        parts: [
          {
            name: 'panel',
            lengthMillimetres: 2500,
            widthMillimetres: 1250,
            followsGrain: false,
            count: 1,
          },
        ],
      },
    ]);
  });

  it('says which side is too big for a Part that Follows Grain', () => {
    const cutList = [
      entry(2441, 600, { followsGrain: true }),
      entry(700, 1221, { followsGrain: true }),
      entry(2441, 1221, { followsGrain: true }),
    ];

    expect(
      groupUnplacedSheetParts(
        [
          unplaced(0, 'too-big', [2441, 600]),
          unplaced(1, 'too-big', [700, 1221]),
          unplaced(2, 'too-big', [2441, 1221]),
        ],
        input(stock, cutList),
      ).map((group) => group.reason),
    ).toEqual(['too-long-grain', 'too-wide-grain', 'too-big-grain']);
  });

  it('measures the sides against the Stock less its Trim', () => {
    const cutList = [
      entry(2421, 1200, { followsGrain: true }),
      entry(2420, 1201, { followsGrain: true }),
    ];

    expect(
      groupUnplacedSheetParts(
        [unplaced(0, 'too-big', [2421, 1200]), unplaced(1, 'too-big', [2420, 1201])],
        input(stock, cutList, 10),
      ).map((group) => group.reason),
    ).toEqual(['too-long-grain', 'too-wide-grain']);
  });

  it('says a Part that Follows Grain and fits each side of some Stock fits no one Stock', () => {
    // Usable at most 2440 long and 1220 wide, but no single Stock holds 2000 × 1000.
    const result = groupUnplacedSheetParts(
      [unplaced(0, 'too-big', [2000, 1000])],
      input(
        [
          [2440, 600],
          [1220, 1220],
        ],
        [entry(2000, 1000, { followsGrain: true })],
      ),
    );

    expect(result.map((group) => group.reason)).toEqual(['no-fit-grain']);
  });

  it('says a Part free to turn that is within the largest size one way or the other fits no one Stock', () => {
    // Usable at most 2440 long and 1220 wide: 2000 × 1000 is within it as it is, 1000 × 2000 once
    // turned, but neither Stock holds either.
    const mixed = [
      [2440, 600],
      [1220, 1220],
    ] as const;

    expect(
      groupUnplacedSheetParts(
        [unplaced(0, 'too-big', [2000, 1000]), unplaced(1, 'too-big', [1000, 2000])],
        input(mixed, [entry(2000, 1000), entry(1000, 2000)]),
      ),
    ).toEqual([
      {
        reason: 'no-fit',
        parts: [
          { lengthMillimetres: 2000, widthMillimetres: 1000, followsGrain: false, count: 1 },
          { lengthMillimetres: 1000, widthMillimetres: 2000, followsGrain: false, count: 1 },
        ],
      },
    ]);
  });

  it('says a Part free to turn exactly the largest size fits no one Stock, not that it is too big', () => {
    // 2440 × 1220 is exactly the longest Length and the widest Width, from different Stock.
    expect(
      groupUnplacedSheetParts(
        [unplaced(0, 'too-big', [2440, 1220])],
        input(
          [
            [2440, 600],
            [1220, 1220],
          ],
          [entry(2440, 1220)],
        ),
      ).map((group) => group.reason),
    ).toEqual(['no-fit']);
  });

  it('says a Part free to turn is too big when it is beyond the largest size one side each way', () => {
    // 2500 is longer than 2440 as it is, and wider than 1220 turned.
    expect(
      groupUnplacedSheetParts(
        [unplaced(0, 'too-big', [2500, 100])],
        input(stock, [entry(2500, 100)]),
      ).map((group) => group.reason),
    ).toEqual(['too-big']);
  });

  it('counts the Parts of one Cut List entry once per reason, each in order of first appearance', () => {
    const cutList = [
      entry(900, 500, { name: 'side', quantity: 3 }),
      entry(3000, 100),
      entry(800, 400, { quantity: 2 }),
    ];

    expect(
      groupUnplacedSheetParts(
        [
          unplaced(0, 'insufficient-stock', [900, 500, 'side']),
          unplaced(0, 'insufficient-stock', [900, 500, 'side']),
          unplaced(1, 'too-big', [3000, 100]),
          unplaced(2, 'insufficient-stock', [800, 400]),
        ],
        input(stock, cutList),
      ),
    ).toEqual([
      {
        reason: 'insufficient-stock',
        parts: [
          {
            name: 'side',
            lengthMillimetres: 900,
            widthMillimetres: 500,
            followsGrain: false,
            count: 2,
          },
          { lengthMillimetres: 800, widthMillimetres: 400, followsGrain: false, count: 1 },
        ],
      },
      {
        reason: 'too-big',
        parts: [{ lengthMillimetres: 3000, widthMillimetres: 100, followsGrain: false, count: 1 }],
      },
    ]);
  });

  it('says a Part that Follows Grain and fits ran out of Stock, not that it is too big', () => {
    const result = groupUnplacedSheetParts(
      [unplaced(0, 'insufficient-stock', [900, 500])],
      input(stock, [entry(900, 500, { followsGrain: true })]),
    );

    expect(result.map((group) => group.reason)).toEqual(['insufficient-stock']);
  });

  it('lists nothing when every Part is placed', () => {
    expect(groupUnplacedSheetParts([], input(stock, [entry(100, 100)]))).toEqual([]);
  });
});

describe('numberedCuts', () => {
  it('numbers the Cuts from 1 in Cut Sequence order', () => {
    const rectangle = {
      xMillimetres: 0,
      yMillimetres: 0,
      lengthMillimetres: 1000,
      widthMillimetres: 500,
    };
    const cuts = numberedCuts(
      layout({
        cutSequence: [
          { piece: rectangle, direction: 'along', positionMillimetres: 300 },
          { piece: rectangle, direction: 'across', positionMillimetres: 600 },
        ],
      }),
      0,
    );

    expect(cuts.map(({ number, direction }) => [number, direction])).toEqual([
      [1, 'along'],
      [2, 'across'],
    ]);
  });

  it('puts each Cut on the middle of its Kerf and where the saw enters the piece it divides', () => {
    // The 4 mm Kerf of the first Cut spans 300–304 across the Width; the second Cut divides the
    // piece that starts 304 from the top and 100 from the start of the Length.
    const cuts = numberedCuts(
      layout({
        cutSequence: [
          {
            piece: {
              xMillimetres: 0,
              yMillimetres: 0,
              lengthMillimetres: 1000,
              widthMillimetres: 500,
            },
            direction: 'along',
            positionMillimetres: 300,
          },
          {
            piece: {
              xMillimetres: 100,
              yMillimetres: 304,
              lengthMillimetres: 900,
              widthMillimetres: 196,
            },
            direction: 'across',
            positionMillimetres: 400,
          },
        ],
      }),
      4,
    );

    expect(cuts.map(({ line, start }) => [line, start])).toEqual([
      [302, 0],
      [402, 304],
    ]);
  });

  it('starts the saw at the start of the Length for a Cut along it', () => {
    const [cut] = numberedCuts(
      layout({
        cutSequence: [
          {
            piece: {
              xMillimetres: 250,
              yMillimetres: 40,
              lengthMillimetres: 700,
              widthMillimetres: 460,
            },
            direction: 'along',
            positionMillimetres: 200,
          },
        ],
      }),
      0,
    );

    expect(cut).toEqual({ number: 1, direction: 'along', line: 200, start: 250 });
  });
});

describe('cutSteps', () => {
  /** A 2440 × 1220 sheet trimmed 10 mm at each edge: 2420 × 1200 usable, from (10, 10). */
  const USABLE = {
    xMillimetres: 10,
    yMillimetres: 10,
    lengthMillimetres: 2420,
    widthMillimetres: 1200,
  };

  const WHOLE = {
    xMillimetres: 0,
    yMillimetres: 0,
    lengthMillimetres: 1000,
    widthMillimetres: 500,
  };

  it('numbers one step per Cut, in Cut Sequence order', () => {
    const steps = cutSteps(
      layout({
        cutSequence: [
          { piece: USABLE, direction: 'along', positionMillimetres: 310 },
          { piece: USABLE, direction: 'across', positionMillimetres: 730 },
        ],
      }),
      4,
    );

    expect(steps.map(({ number, direction }) => [number, direction])).toEqual([
      [1, 'along'],
      [2, 'across'],
    ]);
  });

  it('has no steps when there is no Cut after the Trim', () => {
    expect(cutSteps(layout({}), 4)).toEqual([]);
  });

  it('sets the fence at the size of the first piece a Cut along the Length leaves', () => {
    // The usable area starts 10 mm from the top: the Cut at 310 leaves a first piece 300 wide.
    const [step] = cutSteps(
      layout({ cutSequence: [{ piece: USABLE, direction: 'along', positionMillimetres: 310 }] }),
      4,
    );

    expect(step.fenceMillimetres).toBe(300);
    expect(step.piece).toEqual({ lengthMillimetres: 2420, widthMillimetres: 1200 });
  });

  it('sets the fence at the size of the first piece a Cut across leaves', () => {
    const [step] = cutSteps(
      layout({ cutSequence: [{ piece: USABLE, direction: 'across', positionMillimetres: 730 }] }),
      4,
    );

    expect(step.fenceMillimetres).toBe(720);
  });

  it('measures the fence from where the piece starts, on its own axis', () => {
    // A piece 20 from the start of the Length and 40 from the top.
    const piece = {
      xMillimetres: 20,
      yMillimetres: 40,
      lengthMillimetres: 900,
      widthMillimetres: 400,
    };
    const [along, across] = cutSteps(
      layout({
        cutSequence: [
          { piece, direction: 'along', positionMillimetres: 140 },
          { piece, direction: 'across', positionMillimetres: 320 },
        ],
      }),
      4,
    );

    expect(along.fenceMillimetres).toBe(100);
    expect(along.results.map((r) => [r.lengthMillimetres, r.widthMillimetres])).toEqual([
      [900, 100],
      [900, 296],
    ]);
    expect(across.fenceMillimetres).toBe(300);
    expect(across.results.map((r) => [r.lengthMillimetres, r.widthMillimetres])).toEqual([
      [300, 400],
      [596, 400],
    ]);
  });

  it('says what a Cut along the Length leaves: the piece before it and the piece after the Kerf', () => {
    const [step] = cutSteps(
      layout({ cutSequence: [{ piece: USABLE, direction: 'along', positionMillimetres: 310 }] }),
      4,
    );

    // 1200 − 300 − 4 mm of Kerf = 896 left.
    expect(step.results).toEqual([
      { kind: 'piece', lengthMillimetres: 2420, widthMillimetres: 300 },
      { kind: 'piece', lengthMillimetres: 2420, widthMillimetres: 896 },
    ]);
  });

  it('says what a Cut across leaves', () => {
    const [step] = cutSteps(
      layout({ cutSequence: [{ piece: USABLE, direction: 'across', positionMillimetres: 730 }] }),
      4,
    );

    expect(step.results).toEqual([
      { kind: 'piece', lengthMillimetres: 720, widthMillimetres: 1200 },
      { kind: 'piece', lengthMillimetres: 1696, widthMillimetres: 1200 },
    ]);
  });

  it('names a piece that is a Part, with its key and name, and one that is an Offcut', () => {
    const [step] = cutSteps(
      layout({
        parts: [placed(1, [0, 0, 600, 500], { name: 'side' })],
        leftovers: [leftover('offcut', [604, 0, 396, 500])],
        cutSequence: [{ piece: WHOLE, direction: 'across', positionMillimetres: 600 }],
      }),
      4,
    );

    expect(step.results).toEqual([
      { kind: 'part', key: 'B', name: 'side', lengthMillimetres: 600, widthMillimetres: 500 },
      { kind: 'offcut', lengthMillimetres: 396, widthMillimetres: 500 },
    ]);
  });

  it('calls a leftover below the minimum Offcut Waste, and an unnamed Part has no name', () => {
    const [step] = cutSteps(
      layout({
        parts: [placed(0, [0, 0, 900, 500])],
        leftovers: [leftover('waste', [904, 0, 96, 500])],
        cutSequence: [{ piece: WHOLE, direction: 'across', positionMillimetres: 900 }],
      }),
      4,
    );

    expect(step.results.map(({ kind }) => kind)).toEqual(['part', 'waste']);
    expect(step.results[0]).not.toHaveProperty('name');
  });

  it('names a piece a Part only when the Part lies exactly on it', () => {
    // Each decoy differs from the 720 × 1200 piece at (10, 10) in one measurement only.
    const [step] = cutSteps(
      layout({
        parts: [
          placed(0, [11, 10, 720, 1200]),
          placed(1, [10, 11, 720, 1200]),
          placed(2, [10, 10, 721, 1200]),
          placed(3, [10, 10, 720, 1201]),
        ],
        leftovers: [
          leftover('offcut', [11, 10, 720, 1200]),
          leftover('offcut', [10, 11, 720, 1200]),
          leftover('offcut', [10, 10, 721, 1200]),
          leftover('offcut', [10, 10, 720, 1201]),
        ],
        cutSequence: [{ piece: USABLE, direction: 'across', positionMillimetres: 730 }],
      }),
      4,
    );

    expect(step.results.map(({ kind }) => kind)).toEqual(['piece', 'piece']);
  });

  it('leaves one piece when the Kerf takes the rest', () => {
    const [step] = cutSteps(
      layout({ cutSequence: [{ piece: WHOLE, direction: 'across', positionMillimetres: 996 }] }),
      4,
    );

    expect(step.results).toEqual([
      { kind: 'piece', lengthMillimetres: 996, widthMillimetres: 500 },
    ]);
  });
});

describe('showPercentage', () => {
  it.each([
    [7.7, 'en', '7.7 %'],
    [7.7, 'es', '7,7 %'],
    [7.66, 'en', '7.7 %'],
    [7.64, 'en', '7.6 %'],
    [8, 'en', '8 %'],
    [0, 'en', '0 %'],
    [100, 'en', '100 %'],
  ] as const)('shows %d %% in %s as %s', (percentage, language, text) => {
    expect(showPercentage(percentage, language)).toBe(text);
  });
});
