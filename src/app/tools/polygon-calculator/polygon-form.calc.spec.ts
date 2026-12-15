import { readPolygonForm } from './polygon-form.calc';
import type { PolygonFormTexts } from './polygon-form.calc';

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
