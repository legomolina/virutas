import type { UnitSystemChange } from './job-lengths.calc';
import {
  convertEntryLengths,
  convertJobSettingsEdits,
  convertTypedLength,
} from './job-lengths.calc';

const toImperial: UnitSystemChange = {
  from: 'metric',
  to: 'imperial',
  options: { precision: 16, language: 'en' },
};

const toMetric: UnitSystemChange = {
  from: 'imperial',
  to: 'metric',
  options: { precision: 16, language: 'en' },
};

describe('convertTypedLength', () => {
  it('converts a bare Metric length to fractional inches at the Imperial precision', () => {
    // 2440 mm = 96.063" = 1537.0 sixteenths, so 96 1/16".
    expect(convertTypedLength('2440', toImperial)).toBe('96 1/16"');
  });

  it('rounds to the Imperial precision chosen', () => {
    // 610 mm = 24.0157": 192.13 eighths, so 24"; 1537.0 sixty-fourths, so 24 1/64".
    expect({
      eighths: convertTypedLength('610', {
        ...toImperial,
        options: { precision: 8, language: 'en' },
      }),
      sixtyFourths: convertTypedLength('610', {
        ...toImperial,
        options: { precision: 64, language: 'en' },
      }),
    }).toEqual({ eighths: '24"', sixtyFourths: '24 1/64"' });
  });

  it('converts a bare Imperial length to millimetres, without the approximate mark', () => {
    // 23 5/8" = 600.075 mm, shown to a tenth of a millimetre.
    expect(convertTypedLength('23 5/8', toMetric)).toBe('600.1 mm');
  });

  it('writes the decimal separator of the language', () => {
    expect(
      convertTypedLength('23 5/8', { ...toMetric, options: { precision: 16, language: 'es' } }),
    ).toBe('600,1 mm');
  });

  it('converts a length typed with its unit', () => {
    // 8' = 96" = 2438.4 mm.
    expect(convertTypedLength(`8'`, toMetric)).toBe('2438.4 mm');
  });

  it.each(['', '   ', 'abc', '-600', '1/0'])(
    'leaves %j as typed: it is not a readable length',
    (text) => {
      expect(convertTypedLength(text, toImperial)).toBe(text);
    },
  );

  it('leaves a length as typed when the Unit System is the same', () => {
    expect(convertTypedLength('2440', { ...toImperial, to: 'metric' })).toBe('2440');
  });
});

describe('convertEntryLengths', () => {
  it('converts the Length of each entry and leaves its quantity and name as typed', () => {
    expect(
      convertEntryLengths(
        [
          { id: 1, name: '600', length: '600', quantity: '2' },
          { id: 4, name: '', length: 'abc', quantity: 'x' },
        ],
        toImperial,
      ),
    ).toEqual([
      // 600 mm = 23.622" = 377.95 sixteenths, so 23 5/8".
      { id: 1, name: '600', length: '23 5/8"', quantity: '2' },
      { id: 4, name: '', length: 'abc', quantity: 'x' },
    ]);
  });

  it('converts the Width of a sheet entry too, and leaves whether it Follows Grain', () => {
    expect(
      convertEntryLengths(
        [{ id: 2, name: 'side', length: '2440', width: '1220', quantity: '1', followsGrain: true }],
        toImperial,
      ),
    ).toEqual([
      // 1220 mm = 48.031" = 768.5 sixteenths, so 48 1/16".
      {
        id: 2,
        name: 'side',
        length: '96 1/16"',
        width: '48 1/16"',
        quantity: '1',
        followsGrain: true,
      },
    ]);
  });
});

describe('convertJobSettingsEdits', () => {
  it('converts each job setting changed in the Job and adds none of the others', () => {
    expect(convertJobSettingsEdits({ kerf: '3.2', minimumOffcutWidth: '50' }, toImperial)).toEqual({
      // 3.2 mm = 2.02 sixteenths, so 1/8"; 50 mm = 31.5 sixteenths, so 1 15/16".
      kerf: '1/8"',
      minimumOffcutWidth: '1 15/16"',
    });
  });

  it('leaves a job setting that is not a readable length as typed', () => {
    expect(convertJobSettingsEdits({ trim: 'wide' }, toImperial)).toEqual({ trim: 'wide' });
  });
});
