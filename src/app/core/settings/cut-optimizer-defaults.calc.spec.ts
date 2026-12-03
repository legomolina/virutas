import {
  cutOptimizerDefaults,
  DEFAULT_CUTTING_TYPE,
  DEFAULT_STRATEGY,
  isCuttingType,
  isLinearStrategy,
  isSheetStrategy,
  sheetCutOptimizerDefaults,
} from './cut-optimizer-defaults.calc';

describe('Strategy', () => {
  it('starts on Fewest Stock, which every Cutting Type offers', () => {
    expect(DEFAULT_STRATEGY).toBe('fewest-stock');
    expect(isLinearStrategy(DEFAULT_STRATEGY)).toBe(true);
    expect(isSheetStrategy(DEFAULT_STRATEGY)).toBe(true);
  });

  it('offers Largest Offcut for Linear and Sheet, Simplest Cutting for Sheet only, and none that is unknown', () => {
    expect(isLinearStrategy('largest-offcut')).toBe(true);
    expect(isSheetStrategy('largest-offcut')).toBe(true);
    expect(isLinearStrategy('simplest-cutting')).toBe(false);
    expect(isLinearStrategy(undefined)).toBe(false);
    expect(isSheetStrategy('simplest-cutting')).toBe(true);
    expect(isSheetStrategy('cheapest')).toBe(false);
    expect(isSheetStrategy(1)).toBe(false);
  });
});

describe('cutOptimizerDefaults', () => {
  it('is a 3 mm Kerf, no Trim and a 300 mm minimum Offcut length under Metric', () => {
    expect(cutOptimizerDefaults('metric')).toEqual({
      kerfMillimetres: 3,
      trimMillimetres: 0,
      minimumOffcutLengthMillimetres: 300,
    });
  });

  it('is a 1/8" Kerf, no Trim and a 12" minimum Offcut length under Imperial', () => {
    expect(cutOptimizerDefaults('imperial')).toEqual({
      kerfMillimetres: 3.175,
      trimMillimetres: 0,
      minimumOffcutLengthMillimetres: 304.8,
    });
  });

  it('has no minimum Offcut Width for Linear', () => {
    expect(cutOptimizerDefaults('metric')).not.toHaveProperty('minimumOffcutWidthMillimetres');
    expect(cutOptimizerDefaults('imperial')).not.toHaveProperty('minimumOffcutWidthMillimetres');
  });
});

describe('sheetCutOptimizerDefaults', () => {
  it('adds a 300 mm minimum Offcut Width under Metric', () => {
    expect(sheetCutOptimizerDefaults('metric')).toEqual({
      kerfMillimetres: 3,
      trimMillimetres: 0,
      minimumOffcutLengthMillimetres: 300,
      minimumOffcutWidthMillimetres: 300,
    });
  });

  it('adds a 12" minimum Offcut Width under Imperial', () => {
    expect(sheetCutOptimizerDefaults('imperial')).toEqual({
      kerfMillimetres: 3.175,
      trimMillimetres: 0,
      minimumOffcutLengthMillimetres: 304.8,
      minimumOffcutWidthMillimetres: 304.8,
    });
  });
});

describe('Cutting Type', () => {
  it('starts on Linear', () => {
    expect(DEFAULT_CUTTING_TYPE).toBe('linear');
  });

  it.each(['linear', 'sheet'])('accepts %s', (value) => {
    expect(isCuttingType(value)).toBe(true);
  });

  it.each(['Linear', '', 'both', undefined, 1])('rejects %s', (value) => {
    expect(isCuttingType(value)).toBe(false);
  });
});
