import { readAngle } from './read-angle.calc';
import type { AngleRange } from './read-angle.calc';

const BEVEL: AngleRange = {
  minimum: 0,
  maximum: 45,
  minimumInclusive: true,
  maximumInclusive: true,
};
const ARC: AngleRange = {
  minimum: 0,
  maximum: 360,
  minimumInclusive: false,
  maximumInclusive: true,
};

describe('readAngle', () => {
  it.each([
    ['22.5', 22.5],
    ['22,5', 22.5],
    ['22.5°', 22.5],
    ['  22.5  °  ', 22.5],
    ['7', 7],
    ['22.25', 22.25],
  ])('reads %j as %d degrees', (text, degrees) => {
    expect(readAngle(text, BEVEL)).toEqual({ ok: true, degrees });
  });

  it.each(['', '   '])('reports %j as empty', (text) => {
    expect(readAngle(text, BEVEL)).toEqual({ ok: false, error: 'empty' });
  });

  it.each(['abc', '°', '22.5.1', '22 5', '°22', '22°°', '1e1', '22.', '.5', '22.5 deg', '--5'])(
    'reports %j as unreadable',
    (text) => {
      expect(readAngle(text, BEVEL)).toEqual({ ok: false, error: 'unreadable' });
    },
  );

  it('reads a sign only to reject it', () => {
    expect(readAngle('-22.5°', BEVEL)).toEqual({ ok: false, error: 'out-of-range' });
    expect(readAngle('-0.5', BEVEL)).toEqual({ ok: false, error: 'out-of-range' });
  });

  it('reads -0 as 0', () => {
    expect(readAngle('-0', BEVEL)).toEqual({ ok: true, degrees: 0 });
  });

  describe('with both bounds inclusive', () => {
    it.each([
      ['0', 0],
      ['45', 45],
      ['45.0', 45],
    ])('accepts %j, on a bound or inside', (text, degrees) => {
      expect(readAngle(text, BEVEL)).toEqual({ ok: true, degrees });
    });

    it.each(['45.1', '46', '100000'])('reports %j as out of range', (text) => {
      expect(readAngle(text, BEVEL)).toEqual({ ok: false, error: 'out-of-range' });
    });
  });

  describe('with an exclusive minimum and an inclusive maximum', () => {
    it.each([
      ['0.1', 0.1],
      ['360', 360],
      ['90°', 90],
    ])('accepts %j', (text, degrees) => {
      expect(readAngle(text, ARC)).toEqual({ ok: true, degrees });
    });

    it.each(['0', '-0', '0,0', '360.1', '361'])('reports %j as out of range', (text) => {
      expect(readAngle(text, ARC)).toEqual({ ok: false, error: 'out-of-range' });
    });
  });

  describe('with an inclusive minimum and an exclusive maximum', () => {
    const range: AngleRange = {
      minimum: 10,
      maximum: 20,
      minimumInclusive: true,
      maximumInclusive: false,
    };

    it.each([
      ['10', 10],
      ['19.9', 19.9],
    ])('accepts %j', (text, degrees) => {
      expect(readAngle(text, range)).toEqual({ ok: true, degrees });
    });

    it.each(['9.9', '20', '21'])('reports %j as out of range', (text) => {
      expect(readAngle(text, range)).toEqual({ ok: false, error: 'out-of-range' });
    });
  });

  it('rejects both bounds when exclusive', () => {
    const range: AngleRange = {
      minimum: 10,
      maximum: 20,
      minimumInclusive: false,
      maximumInclusive: false,
    };

    expect(readAngle('10', range)).toEqual({ ok: false, error: 'out-of-range' });
    expect(readAngle('20', range)).toEqual({ ok: false, error: 'out-of-range' });
    expect(readAngle('15', range)).toEqual({ ok: true, degrees: 15 });
  });
});
