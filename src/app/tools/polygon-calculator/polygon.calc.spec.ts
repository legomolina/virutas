import {
  boardLength,
  calculateFlatCircle,
  calculateFlatPolygon,
  mitreAngle,
  readArcAngle,
  readFigure,
  readSegments,
  showMitreAngle,
} from './polygon.calc';

/** Matches a length to two decimals, as the worked examples give them. */
function about(millimetres: number): number {
  return expect.closeTo(millimetres, 2) as number;
}

describe('readArcAngle', () => {
  it('reads an Arc Angle above 0° and up to 360°', () => {
    expect(readArcAngle('360')).toEqual({ ok: true, degrees: 360 });
    expect(readArcAngle('180°')).toEqual({ ok: true, degrees: 180 });
    expect(readArcAngle('0,5')).toEqual({ ok: true, degrees: 0.5 });
  });

  it('rejects 0° and anything above 360°', () => {
    expect(readArcAngle('0')).toEqual({ ok: false, error: 'out-of-range' });
    expect(readArcAngle('361')).toEqual({ ok: false, error: 'out-of-range' });
    expect(readArcAngle('360.01')).toEqual({ ok: false, error: 'out-of-range' });
  });

  it('reports an empty or unreadable Arc Angle', () => {
    expect(readArcAngle(' ')).toEqual({ ok: false, error: 'empty' });
    expect(readArcAngle('a lot')).toEqual({ ok: false, error: 'unreadable' });
  });
});

describe('readSegments', () => {
  it('reads a whole number of Segments from 1 to 100', () => {
    expect(readSegments('6')).toEqual({ ok: true, count: 6 });
    expect(readSegments(' 1 ')).toEqual({ ok: true, count: 1 });
    expect(readSegments('100')).toEqual({ ok: true, count: 100 });
  });

  it('rejects 0, 101 and numbers that are not whole', () => {
    expect(readSegments('0')).toEqual({ ok: false, error: 'out-of-range' });
    expect(readSegments('101')).toEqual({ ok: false, error: 'out-of-range' });
    expect(readSegments('6.5')).toEqual({ ok: false, error: 'out-of-range' });
    expect(readSegments('6,5')).toEqual({ ok: false, error: 'out-of-range' });
    expect(readSegments('6.25')).toEqual({ ok: false, error: 'out-of-range' });
  });

  it('reports empty or unreadable Segments', () => {
    expect(readSegments('')).toEqual({ ok: false, error: 'empty' });
    expect(readSegments('six')).toEqual({ ok: false, error: 'unreadable' });
    expect(readSegments('6 Segments')).toEqual({ ok: false, error: 'unreadable' });
    expect(readSegments('-6')).toEqual({ ok: false, error: 'unreadable' });
  });
});

describe('readFigure', () => {
  it('accepts a closed figure of 3 Segments or more', () => {
    expect(readFigure(360, 3)).toEqual({ ok: true, arcAngleDegrees: 360, segments: 3 });
    expect(readFigure(360, 100)).toEqual({ ok: true, arcAngleDegrees: 360, segments: 100 });
  });

  it('needs at least 3 Segments for a closed figure', () => {
    expect(readFigure(360, 2)).toEqual({ ok: false, error: 'too-few-for-closed' });
    expect(readFigure(360, 1)).toEqual({ ok: false, error: 'too-few-for-closed' });
  });

  it('accepts a partial figure of Segments that each turn through less than 180°', () => {
    expect(readFigure(179.9, 1)).toEqual({ ok: true, arcAngleDegrees: 179.9, segments: 1 });
    expect(readFigure(180, 2)).toEqual({ ok: true, arcAngleDegrees: 180, segments: 2 });
    expect(readFigure(359, 2)).toEqual({ ok: true, arcAngleDegrees: 359, segments: 2 });
  });

  it('rejects Segments that would each turn through 180° or more', () => {
    expect(readFigure(180, 1)).toEqual({ ok: false, error: 'turn-too-large' });
    expect(readFigure(359, 1)).toEqual({ ok: false, error: 'turn-too-large' });
  });
});

describe('mitreAngle', () => {
  it('splits each Segment’s turn between its two ends', () => {
    expect(mitreAngle(360, 6)).toBe(30);
    expect(mitreAngle(360, 8)).toBe(22.5);
    expect(mitreAngle(180, 4)).toBe(22.5);
    expect(mitreAngle(360, 16)).toBe(11.25);
  });
});

describe('calculateFlatPolygon', () => {
  const hexagon = {
    arcAngleDegrees: 360,
    segments: 6,
    givenLength: 'outer',
    lengthMillimetres: 300,
    widthMillimetres: 50,
  } as const;

  it('works out the hexagonal frame from its Outer Length', () => {
    expect(calculateFlatPolygon(hexagon)).toEqual({
      ok: true,
      mitreAngleDegrees: 30,
      outerLengthMillimetres: 300,
      innerLengthMillimetres: about(242.26),
      cornerDiameterMillimetres: about(600),
      acrossFlatsMillimetres: about(519.62),
    });
  });

  it('works out the same frame from its Inner Length', () => {
    expect(
      calculateFlatPolygon({ ...hexagon, givenLength: 'inner', lengthMillimetres: 242.265 }),
    ).toEqual({
      ok: true,
      mitreAngleDegrees: 30,
      outerLengthMillimetres: about(300),
      innerLengthMillimetres: 242.265,
      cornerDiameterMillimetres: about(600),
      acrossFlatsMillimetres: about(519.62),
    });
  });

  it('cuts an arch of 4 Segments over 180° at 22.5°, with no size across flats', () => {
    // 300 ÷ sin 22.5° = 783.94; 300 − 2 × 50 × tan 22.5° = 258.58
    expect(calculateFlatPolygon({ ...hexagon, arcAngleDegrees: 180, segments: 4 })).toEqual({
      ok: true,
      mitreAngleDegrees: 22.5,
      outerLengthMillimetres: 300,
      innerLengthMillimetres: about(258.58),
      cornerDiameterMillimetres: about(783.94),
    });
  });

  it('cuts 16 Segments of a closed figure at 11.25°', () => {
    expect(calculateFlatPolygon({ ...hexagon, segments: 16 })).toMatchObject({
      ok: true,
      mitreAngleDegrees: 11.25,
    });
  });

  it('cuts 3 Segments of a closed figure at 60°, with no size across flats for an odd count', () => {
    // 300 ÷ sin 60° = 346.41; 300 − 2 × 10 × tan 60° = 265.36
    expect(calculateFlatPolygon({ ...hexagon, segments: 3, widthMillimetres: 10 })).toEqual({
      ok: true,
      mitreAngleDegrees: 60,
      outerLengthMillimetres: 300,
      innerLengthMillimetres: about(265.36),
      cornerDiameterMillimetres: about(346.41),
    });
  });

  it('measures a square frame across its corners and across its flats', () => {
    expect(
      calculateFlatPolygon({
        ...hexagon,
        segments: 4,
        lengthMillimetres: 100,
        widthMillimetres: 10,
      }),
    ).toEqual({
      ok: true,
      mitreAngleDegrees: 45,
      outerLengthMillimetres: 100,
      innerLengthMillimetres: about(80),
      cornerDiameterMillimetres: about(141.42),
      acrossFlatsMillimetres: about(100),
    });
  });

  it('rejects a Width that leaves no Inner Length, with the largest Width allowed', () => {
    expect(calculateFlatPolygon({ ...hexagon, widthMillimetres: 260 })).toEqual({
      ok: false,
      error: 'width-too-large',
      maximumWidthMillimetres: about(259.81),
    });
  });

  it('rejects a Width that leaves an Inner Length of exactly 0', () => {
    // A square of Outer Length 100 and Width 50 closes its inside to a point.
    expect(
      calculateFlatPolygon({
        ...hexagon,
        segments: 4,
        lengthMillimetres: 100,
        widthMillimetres: 50,
      }),
    ).toEqual({ ok: false, error: 'width-too-large', maximumWidthMillimetres: about(50) });
  });

  it('accepts a Width just under the limit', () => {
    expect(calculateFlatPolygon({ ...hexagon, widthMillimetres: 259.8 })).toMatchObject({
      ok: true,
    });
  });

  it('never rejects a Width when the Inner Length is given', () => {
    // 10 + 2 × 1000 × tan 30° = 1164.70
    expect(
      calculateFlatPolygon({
        ...hexagon,
        givenLength: 'inner',
        lengthMillimetres: 10,
        widthMillimetres: 1000,
      }),
    ).toMatchObject({ ok: true, outerLengthMillimetres: about(1164.7) });
  });
});

describe('calculateFlatCircle', () => {
  const ring = {
    arcAngleDegrees: 360,
    segments: 12,
    outerDiameterMillimetres: 300,
    innerDiameterMillimetres: 200,
  } as const;

  it('works out the segmented ring of 12 Segments', () => {
    expect(calculateFlatCircle(ring)).toEqual({
      ok: true,
      mitreAngleDegrees: 15,
      outerLengthMillimetres: about(80.38),
      innerLengthMillimetres: about(51.76),
      minimumWidthMillimetres: about(53.41),
    });
  });

  it('works out the solid disc of 12 Segments, with wedges that meet at the centre', () => {
    expect(calculateFlatCircle({ ...ring, innerDiameterMillimetres: 0 })).toEqual({
      ok: true,
      mitreAngleDegrees: 15,
      outerLengthMillimetres: about(80.38),
      innerLengthMillimetres: 0,
      minimumWidthMillimetres: about(150),
    });
  });

  it('works out a partial ring: 4 Segments over 180°', () => {
    // 300 × tan 22.5° = 124.26; 200 × sin 22.5° = 76.54; 150 − 100 × cos 22.5° = 57.61
    expect(calculateFlatCircle({ ...ring, arcAngleDegrees: 180, segments: 4 })).toEqual({
      ok: true,
      mitreAngleDegrees: 22.5,
      outerLengthMillimetres: about(124.26),
      innerLengthMillimetres: about(76.54),
      minimumWidthMillimetres: about(57.61),
    });
  });

  it('works out a square ring', () => {
    // 100 × tan 45° = 100; 50 × sin 45° = 35.36; 50 − 25 × cos 45° = 32.32
    expect(
      calculateFlatCircle({
        arcAngleDegrees: 360,
        segments: 4,
        outerDiameterMillimetres: 100,
        innerDiameterMillimetres: 50,
      }),
    ).toEqual({
      ok: true,
      mitreAngleDegrees: 45,
      outerLengthMillimetres: about(100),
      innerLengthMillimetres: about(35.36),
      minimumWidthMillimetres: about(32.32),
    });
  });

  it('rejects an inner diameter equal to the outer one', () => {
    expect(calculateFlatCircle({ ...ring, innerDiameterMillimetres: 300 })).toEqual({
      ok: false,
      error: 'inner-not-smaller',
    });
  });

  it('rejects an inner diameter larger than the outer one', () => {
    expect(calculateFlatCircle({ ...ring, innerDiameterMillimetres: 300.5 })).toEqual({
      ok: false,
      error: 'inner-not-smaller',
    });
  });

  it('accepts an inner diameter just under the outer one', () => {
    expect(calculateFlatCircle({ ...ring, innerDiameterMillimetres: 299.9 })).toMatchObject({
      ok: true,
    });
  });
});

describe('boardLength', () => {
  it('measures the hexagonal frame: 1679.91 mm with a 3 mm Kerf', () => {
    expect(
      boardLength({
        segments: 6,
        outerLengthMillimetres: 300,
        innerLengthMillimetres: 242.26,
        widthMillimetres: 50,
        mitreAngleDegrees: 30,
        kerfMillimetres: 3,
      }),
    ).toBeCloseTo(1679.91, 1);
  });

  it('measures an Upright octagonal box by its Thickness', () => {
    // Outer 200, Thickness 20: Inner Length 183.43. Worked by hand, see the issue's formula.
    expect(
      boardLength({
        segments: 8,
        outerLengthMillimetres: 200,
        innerLengthMillimetres: 183.43,
        widthMillimetres: 20,
        mitreAngleDegrees: 22.5,
        kerfMillimetres: 3,
      }),
    ).toBeCloseTo(1571.24, 1);
  });

  it('measures a segmented ring by its minimum Width', () => {
    expect(
      boardLength({
        segments: 12,
        outerLengthMillimetres: 80.38,
        innerLengthMillimetres: 51.76,
        widthMillimetres: 53.41,
        mitreAngleDegrees: 15,
        kerfMillimetres: 3,
      }),
    ).toBeCloseTo(847.53, 1);
  });

  it('adds nothing for a Kerf of 0', () => {
    expect(
      boardLength({
        segments: 4,
        outerLengthMillimetres: 100,
        innerLengthMillimetres: 100,
        widthMillimetres: 10,
        mitreAngleDegrees: 0,
        kerfMillimetres: 0,
      }),
    ).toBe(400);
  });

  it('counts one more Kerf than Segments, each widened by the angle', () => {
    expect(
      boardLength({
        segments: 1,
        outerLengthMillimetres: 0,
        innerLengthMillimetres: 0,
        widthMillimetres: 0,
        mitreAngleDegrees: 60,
        kerfMillimetres: 1,
      }),
    ).toBeCloseTo(4, 9);
  });
});

describe('showMitreAngle', () => {
  it('shows a whole angle without decimals', () => {
    expect(showMitreAngle(30, 'en')).toEqual({ text: '30°' });
  });

  it('shows one decimal when it is exact', () => {
    expect(showMitreAngle(22.5, 'en')).toEqual({ text: '22.5°' });
    expect(showMitreAngle(22.5, 'es')).toEqual({ text: '22,5°' });
  });

  it('adds the exact value to two decimals when one decimal rounds it', () => {
    expect(showMitreAngle(11.25, 'en')).toEqual({ text: '11.3°', exact: '11.25°' });
    expect(showMitreAngle(11.25, 'es')).toEqual({ text: '11,3°', exact: '11,25°' });
    // 360° in 7 Segments: 25.714…°
    expect(showMitreAngle(360 / 14, 'en')).toEqual({ text: '25.7°', exact: '25.71°' });
  });

  it('warns above 45° with the complement', () => {
    expect(showMitreAngle(60, 'en')).toEqual({ text: '60°', complement: '30°' });
    expect(showMitreAngle(67.5, 'es')).toEqual({ text: '67,5°', complement: '22,5°' });
  });

  it('does not warn at 45°', () => {
    expect(showMitreAngle(45, 'en')).toEqual({ text: '45°' });
  });

  it('rounds the complement of a rounded angle on its own', () => {
    // 340° in 3 Segments: 56.666…°, complement 33.333…°
    expect(showMitreAngle(340 / 6, 'en')).toEqual({
      text: '56.7°',
      exact: '56.67°',
      complement: '33.3°',
    });
  });
});
