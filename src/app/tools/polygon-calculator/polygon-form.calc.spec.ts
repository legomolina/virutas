import { readCircleForm, readPolygonForm } from './polygon-form.calc';
import type { CircleFormTexts, PolygonFormTexts } from './polygon-form.calc';

const HEXAGON: PolygonFormTexts = {
  arcAngle: '360',
  segments: '6',
  givenLength: 'outer',
  length: '300',
  width: '50',
};

function about(millimetres: number): number {
  return expect.closeTo(millimetres, 2) as number;
}

describe('readPolygonForm', () => {
  it('works out the hexagonal frame in millimetres', () => {
    expect(readPolygonForm(HEXAGON, 'metric')).toStrictEqual({
      errors: {},
      figure: { arcAngleDegrees: 360, segments: 6 },
      result: {
        givenLength: 'outer',
        mitreAngleDegrees: 30,
        widthMillimetres: 50,
        outerLengthMillimetres: 300,
        innerLengthMillimetres: about(242.26),
        cornerDiameterMillimetres: about(600),
        acrossFlatsMillimetres: about(519.62),
      },
    });
  });

  it('reads lengths in the Unit System from Settings', () => {
    // 11 13/16" = 300.0375 mm, 2" = 50.8 mm
    expect(
      readPolygonForm({ ...HEXAGON, length: '11 13/16', width: '2' }, 'imperial').result,
    ).toMatchObject({
      outerLengthMillimetres: about(300.04),
      widthMillimetres: about(50.8),
    });
  });

  it('works out the Outer Length from the Inner Length', () => {
    expect(
      readPolygonForm({ ...HEXAGON, givenLength: 'inner', length: '242.265' }, 'metric').result,
    ).toMatchObject({ givenLength: 'inner', outerLengthMillimetres: about(300) });
  });

  it('has the figure but no result and no error while the lengths are empty', () => {
    expect(readPolygonForm({ ...HEXAGON, length: '', width: '' }, 'metric')).toStrictEqual({
      errors: {},
      figure: { arcAngleDegrees: 360, segments: 6 },
    });
  });

  it('has no result while either length is empty', () => {
    const figureOnly = { errors: {}, figure: { arcAngleDegrees: 360, segments: 6 } };

    expect(readPolygonForm({ ...HEXAGON, length: '' }, 'metric')).toStrictEqual(figureOnly);
    expect(readPolygonForm({ ...HEXAGON, width: '' }, 'metric')).toStrictEqual(figureOnly);
  });

  it('has neither figure nor result while the Arc Angle or the Segments cannot be used', () => {
    expect(readPolygonForm({ ...HEXAGON, arcAngle: 'x' }, 'metric')).toStrictEqual({
      errors: { arcAngle: 'unreadable' },
    });
    expect(readPolygonForm({ ...HEXAGON, segments: 'x' }, 'metric')).toStrictEqual({
      errors: { segments: 'unreadable' },
    });
  });

  it('has neither figure nor result while the Arc Angle or the Segments are empty', () => {
    expect(readPolygonForm({ ...HEXAGON, arcAngle: '' }, 'metric')).toStrictEqual({ errors: {} });
    expect(readPolygonForm({ ...HEXAGON, segments: ' ' }, 'metric')).toStrictEqual({ errors: {} });
  });

  it('reports each value that cannot be used on its own field', () => {
    expect(
      readPolygonForm(
        { ...HEXAGON, arcAngle: 'x', segments: '101', length: '0', width: 'wide' },
        'metric',
      ),
    ).toStrictEqual({
      errors: {
        arcAngle: 'unreadable',
        segments: 'out-of-range',
        length: 'not-positive',
        width: 'unreadable',
      },
    });
  });

  it('reports an Arc Angle out of range', () => {
    expect(readPolygonForm({ ...HEXAGON, arcAngle: '361' }, 'metric')).toStrictEqual({
      errors: { arcAngle: 'out-of-range' },
    });
  });

  it('reports too few Segments for a closed figure on the Segments', () => {
    expect(readPolygonForm({ ...HEXAGON, segments: '2' }, 'metric')).toStrictEqual({
      errors: { segments: 'too-few-for-closed' },
    });
  });

  it('reports Segments that turn through 180° or more on the Segments', () => {
    expect(readPolygonForm({ ...HEXAGON, arcAngle: '180', segments: '1' }, 'metric')).toStrictEqual(
      {
        errors: { segments: 'turn-too-large' },
      },
    );
  });

  it('keeps reporting the lengths while the figure is wrong', () => {
    expect(readPolygonForm({ ...HEXAGON, segments: '2', width: '-5' }, 'metric')).toStrictEqual({
      errors: { segments: 'too-few-for-closed', width: 'not-positive' },
    });
  });

  it('reports a Width that leaves no Inner Length on the Width, with the limit', () => {
    expect(readPolygonForm({ ...HEXAGON, width: '260' }, 'metric')).toStrictEqual({
      errors: { width: 'too-large' },
      figure: { arcAngleDegrees: 360, segments: 6 },
      maximumWidthMillimetres: about(259.81),
    });
  });
});

const RING: CircleFormTexts = {
  arcAngle: '360',
  segments: '12',
  outerDiameter: '300',
  innerDiameter: '200',
};

describe('readCircleForm', () => {
  it('works out the segmented ring in millimetres', () => {
    expect(readCircleForm(RING, 'metric')).toStrictEqual({
      errors: {},
      figure: { arcAngleDegrees: 360, segments: 12 },
      result: {
        mitreAngleDegrees: 15,
        outerDiameterMillimetres: 300,
        innerDiameterMillimetres: 200,
        outerLengthMillimetres: about(80.38),
        innerLengthMillimetres: about(51.76),
        minimumWidthMillimetres: about(53.41),
      },
    });
  });

  it('reads the diameters in the Unit System from Settings', () => {
    // 12" = 304.8 mm, 8" = 203.2 mm: 304.8 × tan 15° = 81.67; 203.2 × sin 15° = 52.59;
    // 152.4 − 101.6 × cos 15° = 54.26
    expect(
      readCircleForm({ ...RING, outerDiameter: '12', innerDiameter: '8' }, 'imperial').result,
    ).toMatchObject({
      outerDiameterMillimetres: about(304.8),
      innerDiameterMillimetres: about(203.2),
      outerLengthMillimetres: about(81.67),
      innerLengthMillimetres: about(52.59),
      minimumWidthMillimetres: about(54.26),
    });
  });

  it('works out a solid disc when the inner diameter is empty', () => {
    expect(readCircleForm({ ...RING, innerDiameter: ' ' }, 'metric').result).toStrictEqual({
      mitreAngleDegrees: 15,
      outerDiameterMillimetres: 300,
      innerDiameterMillimetres: 0,
      outerLengthMillimetres: about(80.38),
      innerLengthMillimetres: 0,
      minimumWidthMillimetres: about(150),
    });
  });

  it('works out a solid disc when the inner diameter is 0', () => {
    expect(readCircleForm({ ...RING, innerDiameter: '0' }, 'metric').result).toMatchObject({
      innerDiameterMillimetres: 0,
      innerLengthMillimetres: 0,
      minimumWidthMillimetres: about(150),
    });
  });

  it('has the figure but no result and no error while the outer diameter is empty', () => {
    expect(readCircleForm({ ...RING, outerDiameter: '' }, 'metric')).toStrictEqual({
      errors: {},
      figure: { arcAngleDegrees: 360, segments: 12 },
    });
  });

  it('reports each value that cannot be used on its own field', () => {
    expect(
      readCircleForm(
        { arcAngle: '0', segments: 'x', outerDiameter: '0', innerDiameter: 'wide' },
        'metric',
      ),
    ).toStrictEqual({
      errors: {
        arcAngle: 'out-of-range',
        segments: 'unreadable',
        outerDiameter: 'not-positive',
        innerDiameter: 'unreadable',
      },
    });
  });

  it('reports a negative inner diameter', () => {
    expect(readCircleForm({ ...RING, innerDiameter: '-5' }, 'metric')).toStrictEqual({
      errors: { innerDiameter: 'negative' },
      figure: { arcAngleDegrees: 360, segments: 12 },
    });
  });

  it('reports a figure the Segments cannot make on the Segments', () => {
    expect(readCircleForm({ ...RING, segments: '2' }, 'metric')).toStrictEqual({
      errors: { segments: 'too-few-for-closed' },
    });
  });

  it('reports an inner diameter not smaller than the outer one, with the outer diameter', () => {
    expect(readCircleForm({ ...RING, innerDiameter: '300' }, 'metric')).toStrictEqual({
      errors: { innerDiameter: 'not-smaller' },
      figure: { arcAngleDegrees: 360, segments: 12 },
      outerDiameterMillimetres: 300,
    });
  });

  it('works out a partial ring', () => {
    expect(
      readCircleForm({ ...RING, arcAngle: '180', segments: '4' }, 'metric').result,
    ).toMatchObject({ mitreAngleDegrees: 22.5, outerLengthMillimetres: about(124.26) });
  });
});
