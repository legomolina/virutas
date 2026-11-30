import { readJobSettings, readSheetJobSettings } from './job-settings.calc';

describe('readSheetJobSettings', () => {
  const SHEET = { kerf: '3', trim: '10', minimumOffcutLength: '300', minimumOffcutWidth: '150' };

  it('reads the Kerf, Trim and minimum Offcut Length and Width in millimetres', () => {
    expect(readSheetJobSettings(SHEET, 'metric')).toStrictEqual({
      errors: {},
      settings: {
        kerfMillimetres: 3,
        trimMillimetres: 10,
        minimumOffcutLengthMillimetres: 300,
        minimumOffcutWidthMillimetres: 150,
      },
    });
  });

  it('reads the minimum Offcut Width as a bare number in the preferred Unit System', () => {
    expect(
      readSheetJobSettings({ ...SHEET, minimumOffcutWidth: '6' }, 'imperial').settings
        ?.minimumOffcutWidthMillimetres,
    ).toBeCloseTo(152.4, 9);
  });

  it('accepts zero for the minimum Offcut Width', () => {
    expect(
      readSheetJobSettings({ ...SHEET, minimumOffcutWidth: '0' }, 'metric').settings
        ?.minimumOffcutWidthMillimetres,
    ).toBe(0);
  });

  it.each([
    ['-1', 'negative'],
    ['wide', 'unreadable'],
    ['', 'empty'],
  ] as const)(
    'flags the minimum Offcut Width %j as %s, on the minimum Offcut Width only',
    (minimumOffcutWidth, error) => {
      expect(readSheetJobSettings({ ...SHEET, minimumOffcutWidth }, 'metric')).toStrictEqual({
        errors: { minimumOffcutWidth: error },
      });
    },
  );

  it('gives no settings when only a setting shared with Linear cannot be used', () => {
    expect(readSheetJobSettings({ ...SHEET, trim: '' }, 'metric')).toStrictEqual({
      errors: { trim: 'empty' },
    });
  });

  it('flags the settings it shares with Linear the same way', () => {
    expect(
      readSheetJobSettings({ ...SHEET, kerf: '-3', minimumOffcutWidth: 'x' }, 'metric'),
    ).toStrictEqual({ errors: { kerf: 'negative', minimumOffcutWidth: 'unreadable' } });
  });
});

describe('readJobSettings', () => {
  it('reads the Kerf, Trim and minimum Offcut length in millimetres', () => {
    expect(
      readJobSettings({ kerf: '3 mm', trim: '5 mm', minimumOffcutLength: '300 mm' }, 'metric'),
    ).toStrictEqual({
      errors: {},
      settings: { kerfMillimetres: 3, trimMillimetres: 5, minimumOffcutLengthMillimetres: 300 },
    });
  });

  it('accepts zero for every setting', () => {
    expect(
      readJobSettings({ kerf: '0', trim: '0 mm', minimumOffcutLength: '0"' }, 'metric'),
    ).toStrictEqual({
      errors: {},
      settings: { kerfMillimetres: 0, trimMillimetres: 0, minimumOffcutLengthMillimetres: 0 },
    });
  });

  it('reads bare numbers in the preferred Unit System', () => {
    expect(
      readJobSettings({ kerf: '1/8', trim: '1/2', minimumOffcutLength: '10' }, 'imperial'),
    ).toStrictEqual({
      errors: {},
      settings: {
        kerfMillimetres: 3.175,
        trimMillimetres: 12.7,
        minimumOffcutLengthMillimetres: 254,
      },
    });
  });

  it.each([
    ['-1 mm', 'negative'],
    ['3oo', 'unreadable'],
    ['', 'empty'],
    ['   ', 'empty'],
  ] as const)('flags the Kerf %j as %s, on the Kerf only', (kerf, error) => {
    expect(
      readJobSettings({ kerf, trim: '5', minimumOffcutLength: '300' }, 'metric'),
    ).toStrictEqual({ errors: { kerf: error } });
  });

  it('flags the Trim on the Trim only', () => {
    expect(
      readJobSettings({ kerf: '3', trim: '-5', minimumOffcutLength: '300' }, 'metric'),
    ).toStrictEqual({ errors: { trim: 'negative' } });
  });

  it('flags the minimum Offcut length on the minimum Offcut length only', () => {
    expect(
      readJobSettings({ kerf: '3', trim: '5', minimumOffcutLength: 'abc' }, 'metric'),
    ).toStrictEqual({ errors: { minimumOffcutLength: 'unreadable' } });
  });

  it('flags every setting that cannot be used at once', () => {
    expect(
      readJobSettings({ kerf: '-3', trim: '', minimumOffcutLength: 'one foot' }, 'metric'),
    ).toStrictEqual({
      errors: { kerf: 'negative', trim: 'empty', minimumOffcutLength: 'unreadable' },
    });
  });
});
