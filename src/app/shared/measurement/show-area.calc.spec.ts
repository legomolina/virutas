import { showArea } from './show-area.calc';

describe('showArea', () => {
  describe('Metric', () => {
    it.each([
      // Worked example: a 2440 × 1220 mm sheet is 2 976 800 mm² = 2.9768 m².
      { squareMillimetres: 2_976_800, language: 'en', expected: '≈ 2.98 m²' },
      { squareMillimetres: 2_976_800, language: 'es', expected: '≈ 2,98 m²' },
      { squareMillimetres: 1_000_000, language: 'en', expected: '1 m²' },
      { squareMillimetres: 1_500_000, language: 'en', expected: '1.5 m²' },
      { squareMillimetres: 1_500_000, language: 'es', expected: '1,5 m²' },
      { squareMillimetres: 2_500_000, language: 'es', expected: '2,5 m²' },
      { squareMillimetres: 10_000_000, language: 'en', expected: '10 m²' },
      { squareMillimetres: 0, language: 'en', expected: '0 m²' },
      { squareMillimetres: 4999, language: 'en', expected: '≈ 0 m²' },
      { squareMillimetres: 5000, language: 'en', expected: '≈ 0.01 m²' },
      { squareMillimetres: 1_004_999, language: 'en', expected: '≈ 1 m²' },
      { squareMillimetres: 1_005_000, language: 'en', expected: '≈ 1.01 m²' },
      { squareMillimetres: -1_500_000, language: 'en', expected: '-1.5 m²' },
      { squareMillimetres: -1000, language: 'en', expected: '≈ 0 m²' },
    ] as const)(
      'shows $squareMillimetres mm² ($language) as $expected',
      ({ squareMillimetres, language, expected }) => {
        expect(showArea(squareMillimetres, 'metric', { language }).text).toBe(expected);
      },
    );
  });

  describe('Imperial', () => {
    it.each([
      // Worked example: the same sheet is 2 976 800 / 92 903.04 = 32.0420 ft².
      { squareMillimetres: 2_976_800, language: 'en', expected: '≈ 32.04 ft²' },
      { squareMillimetres: 2_976_800, language: 'es', expected: '≈ 32,04 ft²' },
      // 1 ft² = 304.8 × 304.8 mm² = 92 903.04 mm².
      { squareMillimetres: 92_903.04, language: 'en', expected: '1 ft²' },
      { squareMillimetres: 139_354.56, language: 'en', expected: '1.5 ft²' },
      { squareMillimetres: 139_354.56, language: 'es', expected: '1,5 ft²' },
      { squareMillimetres: 0, language: 'en', expected: '0 ft²' },
      { squareMillimetres: -139_354.56, language: 'en', expected: '-1.5 ft²' },
    ] as const)(
      'shows $squareMillimetres mm² ($language) as $expected',
      ({ squareMillimetres, language, expected }) => {
        expect(showArea(squareMillimetres, 'imperial', { language }).text).toBe(expected);
      },
    );
  });

  it.each([
    { squareMillimetres: 1_500_000, unitSystem: 'metric', approximate: false },
    { squareMillimetres: 2_976_800, unitSystem: 'metric', approximate: true },
    { squareMillimetres: 4999, unitSystem: 'metric', approximate: true },
    { squareMillimetres: 139_354.56, unitSystem: 'imperial', approximate: false },
    { squareMillimetres: 2_976_800, unitSystem: 'imperial', approximate: true },
    // 0.0001 ft² rounds to zero.
    { squareMillimetres: 9, unitSystem: 'imperial', approximate: true },
  ] as const)(
    'flags $squareMillimetres mm² in $unitSystem as approximate: $approximate',
    ({ squareMillimetres, unitSystem, approximate }) => {
      expect(showArea(squareMillimetres, unitSystem, { language: 'en' }).approximate).toBe(
        approximate,
      );
    },
  );

  it('has no thousands separator', () => {
    expect(showArea(1_234_000_000, 'metric', { language: 'es' }).text).toBe('1234 m²');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects %d, which is not an area',
    (value) => {
      expect(() => showArea(value, 'metric', { language: 'en' })).toThrow(
        new RangeError('Cannot show an area that is not a finite number of square millimetres'),
      );
    },
  );
});
