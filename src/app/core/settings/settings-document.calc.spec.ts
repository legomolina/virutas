import {
  chosenSettings,
  isImperialPrecision,
  isOutdatedDocument,
  isSettingLength,
  isTheme,
  isUnitSystem,
  settingsDocument,
} from './settings-document.calc';

describe('settingsDocument', () => {
  it('holds only the version when nothing was chosen', () => {
    expect(settingsDocument({})).toStrictEqual({ version: 2 });
  });

  it('holds every chosen Setting, the Cut Optimizer defaults grouped per Cutting Type', () => {
    expect(
      settingsDocument({
        unitSystem: 'imperial',
        imperialPrecision: 32,
        language: 'es',
        cuttingType: 'sheet',
        linear: { kerfMillimetres: 2.5, trimMillimetres: 10, minimumOffcutLengthMillimetres: 500 },
        sheet: {
          kerfMillimetres: 4,
          trimMillimetres: 5,
          minimumOffcutLengthMillimetres: 600,
          minimumOffcutWidthMillimetres: 250,
        },
      }),
    ).toEqual({
      version: 2,
      unitSystem: 'imperial',
      imperialPrecision: 32,
      language: 'es',
      cutOptimizer: {
        cuttingType: 'sheet',
        linear: { kerfMillimetres: 2.5, trimMillimetres: 10, minimumOffcutLengthMillimetres: 500 },
        sheet: {
          kerfMillimetres: 4,
          trimMillimetres: 5,
          minimumOffcutLengthMillimetres: 600,
          minimumOffcutWidthMillimetres: 250,
        },
      },
    });
  });

  it('leaves out each value that was not chosen', () => {
    expect(
      settingsDocument({ imperialPrecision: 16, linear: { kerfMillimetres: 0 } }),
    ).toStrictEqual({
      version: 2,
      imperialPrecision: 16,
      cutOptimizer: { linear: { kerfMillimetres: 0 } },
    });
    expect(
      settingsDocument({
        unitSystem: 'metric',
        language: 'en',
        linear: { trimMillimetres: 5, kerfMillimetres: undefined },
      }),
    ).toStrictEqual({
      version: 2,
      unitSystem: 'metric',
      language: 'en',
      cutOptimizer: { linear: { trimMillimetres: 5 } },
    });
    expect(settingsDocument({ sheet: { minimumOffcutWidthMillimetres: 250 } })).toStrictEqual({
      version: 2,
      cutOptimizer: { sheet: { minimumOffcutWidthMillimetres: 250 } },
    });
    expect(settingsDocument({ cuttingType: 'linear' })).toStrictEqual({
      version: 2,
      cutOptimizer: { cuttingType: 'linear' },
    });
  });

  it('saves a minimum Offcut Width only for Sheet, and only valid lengths', () => {
    expect(
      settingsDocument({
        linear: { kerfMillimetres: 2, minimumOffcutWidthMillimetres: 250 } as object,
        sheet: { kerfMillimetres: -1, trimMillimetres: 3 },
      }),
    ).toStrictEqual({
      version: 2,
      cutOptimizer: { linear: { kerfMillimetres: 2 }, sheet: { trimMillimetres: 3 } },
    });
  });

  it('leaves out a Cutting Type whose defaults were all left unchosen', () => {
    expect(settingsDocument({ linear: { kerfMillimetres: undefined }, sheet: {} })).toStrictEqual({
      version: 2,
    });
  });
});

describe('chosenSettings', () => {
  it('reads back every Setting of a saved document', () => {
    expect(
      chosenSettings({
        version: 2,
        unitSystem: 'metric',
        imperialPrecision: 64,
        language: 'en',
        cutOptimizer: {
          cuttingType: 'sheet',
          linear: { kerfMillimetres: 3.2, trimMillimetres: 0, minimumOffcutLengthMillimetres: 250 },
          sheet: {
            kerfMillimetres: 4,
            trimMillimetres: 6,
            minimumOffcutLengthMillimetres: 700,
            minimumOffcutWidthMillimetres: 350,
          },
        },
      }),
    ).toEqual({
      unitSystem: 'metric',
      imperialPrecision: 64,
      language: 'en',
      cuttingType: 'sheet',
      linear: { kerfMillimetres: 3.2, trimMillimetres: 0, minimumOffcutLengthMillimetres: 250 },
      sheet: {
        kerfMillimetres: 4,
        trimMillimetres: 6,
        minimumOffcutLengthMillimetres: 700,
        minimumOffcutWidthMillimetres: 350,
      },
    });
  });

  it('reads nothing from a document with only the version', () => {
    expect(chosenSettings({ version: 2 })).toEqual({});
  });

  it.each([
    ['a missing version', { unitSystem: 'imperial' }],
    ['an unknown version', { version: 3, unitSystem: 'imperial' }],
    ['version zero', { version: 0, unitSystem: 'imperial' }],
    ['a version written as text', { version: '2', unitSystem: 'imperial' }],
    ['nothing saved', undefined],
    ['null', null],
    ['a number', 1],
    ['text', 'imperial'],
    ['a list', [2, 'imperial']],
  ])('ignores %s', (_description, saved) => {
    expect(chosenSettings(saved)).toEqual({});
  });

  it('drops an invalid field and keeps the others', () => {
    expect(
      chosenSettings({
        version: 2,
        unitSystem: 'furlongs',
        imperialPrecision: 12,
        language: 'fr',
        cutOptimizer: {
          cuttingType: 'round',
          linear: {
            kerfMillimetres: -1,
            trimMillimetres: '10',
            minimumOffcutLengthMillimetres: 500,
          },
          sheet: { kerfMillimetres: 2, minimumOffcutWidthMillimetres: Number.NaN },
        },
      }),
    ).toStrictEqual({
      linear: { minimumOffcutLengthMillimetres: 500 },
      sheet: { kerfMillimetres: 2 },
    });
    expect(
      chosenSettings({
        version: 2,
        imperialPrecision: 8,
        cutOptimizer: {
          cuttingType: 'sheet',
          linear: { kerfMillimetres: 2, minimumOffcutLengthMillimetres: -5 },
        },
      }),
    ).toStrictEqual({
      imperialPrecision: 8,
      cuttingType: 'sheet',
      linear: { kerfMillimetres: 2 },
    });
  });

  it('reads no minimum Offcut Width for Linear', () => {
    expect(
      chosenSettings({
        version: 2,
        cutOptimizer: { linear: { kerfMillimetres: 2, minimumOffcutWidthMillimetres: 250 } },
      }),
    ).toStrictEqual({ linear: { kerfMillimetres: 2 } });
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['a list', [2]],
    ['a number', 5],
    ['text', 'kerf'],
  ])('keeps the global Settings when the Cut Optimizer group is %s', (_description, group) => {
    expect(chosenSettings({ version: 2, language: 'es', cutOptimizer: group })).toStrictEqual({
      language: 'es',
    });
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['a list', [2]],
    ['text', 'kerf'],
  ])('keeps the other Cutting Type when one defaults group is %s', (_description, group) => {
    expect(
      chosenSettings({
        version: 2,
        cutOptimizer: { cuttingType: 'sheet', linear: group, sheet: { trimMillimetres: 4 } },
      }),
    ).toStrictEqual({ cuttingType: 'sheet', sheet: { trimMillimetres: 4 } });
    expect(
      chosenSettings({
        version: 2,
        cutOptimizer: { linear: { trimMillimetres: 4 }, sheet: group },
      }),
    ).toStrictEqual({ linear: { trimMillimetres: 4 } });
  });

  it('round-trips a document it built', () => {
    const chosen = {
      unitSystem: 'imperial',
      imperialPrecision: 8,
      cuttingType: 'sheet',
      linear: { trimMillimetres: 6 },
      sheet: { minimumOffcutWidthMillimetres: 0 },
    } as const;

    expect(chosenSettings(settingsDocument(chosen))).toEqual(chosen);
  });
});

describe('a document saved by the first version', () => {
  it('moves its Cut Optimizer defaults under Linear', () => {
    expect(
      chosenSettings({
        version: 1,
        unitSystem: 'imperial',
        language: 'es',
        cutOptimizer: {
          kerfMillimetres: 2.5,
          trimMillimetres: 10,
          minimumOffcutLengthMillimetres: 500,
        },
      }),
    ).toStrictEqual({
      unitSystem: 'imperial',
      language: 'es',
      linear: { kerfMillimetres: 2.5, trimMillimetres: 10, minimumOffcutLengthMillimetres: 500 },
    });
  });

  it('is saved back in the current version with the defaults under Linear', () => {
    const saved = {
      version: 1,
      theme: 'dark',
      cutOptimizer: { kerfMillimetres: 2.5, trimMillimetres: 0 },
    };

    expect(settingsDocument(chosenSettings(saved))).toStrictEqual({
      version: 2,
      theme: 'dark',
      cutOptimizer: { linear: { kerfMillimetres: 2.5, trimMillimetres: 0 } },
    });
  });

  it('drops an invalid default and keeps the others', () => {
    expect(
      chosenSettings({
        version: 1,
        cutOptimizer: {
          kerfMillimetres: -1,
          trimMillimetres: 4,
          minimumOffcutLengthMillimetres: 'x',
        },
      }),
    ).toStrictEqual({ linear: { trimMillimetres: 4 } });
  });

  it('gives no Sheet defaults or Cutting Type, even when the old group holds them', () => {
    expect(
      chosenSettings({
        version: 1,
        cutOptimizer: {
          cuttingType: 'sheet',
          sheet: { kerfMillimetres: 2 },
          minimumOffcutWidthMillimetres: 250,
        },
      }),
    ).toStrictEqual({});
  });

  it('is outdated, unlike a document in the current version or anything else', () => {
    expect(isOutdatedDocument({ version: 1 })).toBe(true);
    expect(isOutdatedDocument({ version: 2 })).toBe(false);
    expect(isOutdatedDocument({ version: 3 })).toBe(false);
    expect(isOutdatedDocument({ version: '1' })).toBe(false);
    expect(isOutdatedDocument({})).toBe(false);
    expect(isOutdatedDocument(1)).toBe(false);
    expect(isOutdatedDocument(undefined)).toBe(false);
  });
});

describe('Theme in the settings document', () => {
  it.each(['light', 'dark'] as const)('saves and reads back %s', (theme) => {
    expect(settingsDocument({ theme })).toStrictEqual({ version: 2, theme });
    expect(chosenSettings({ version: 2, theme })).toStrictEqual({ theme });
  });

  it.each([
    ['system', 'system'],
    ['another colour', 'sepia'],
    ['a different case', 'Dark'],
    ['a number', 1],
    ['null', null],
  ])('drops %s and keeps the other Settings', (_description, theme) => {
    expect(chosenSettings({ version: 2, theme, unitSystem: 'imperial' })).toStrictEqual({
      unitSystem: 'imperial',
    });
  });

  it.each(['light', 'dark', 'system'])('accepts only light and dark: %s', (value) => {
    expect(isTheme(value)).toBe(value !== 'system');
  });
});

describe('Strategy in the settings document', () => {
  it("saves each Cutting Type's Strategy beside its other defaults, and reads it back", () => {
    const document = {
      version: 2,
      cutOptimizer: {
        linear: { kerfMillimetres: 2, strategy: 'largest-offcut' },
        sheet: { strategy: 'fewest-stock' },
      },
    };

    expect(
      settingsDocument({
        linear: { kerfMillimetres: 2 },
        linearStrategy: 'largest-offcut',
        sheetStrategy: 'fewest-stock',
      }),
    ).toStrictEqual(document);
    expect(chosenSettings(document)).toStrictEqual({
      linear: { kerfMillimetres: 2 },
      linearStrategy: 'largest-offcut',
      sheetStrategy: 'fewest-stock',
    });
  });

  it('keeps the Linear and Sheet Strategies apart', () => {
    expect(settingsDocument({ linearStrategy: 'largest-offcut' })).toStrictEqual({
      version: 2,
      cutOptimizer: { linear: { strategy: 'largest-offcut' } },
    });
    expect(
      chosenSettings({ version: 2, cutOptimizer: { linear: { strategy: 'largest-offcut' } } }),
    ).toStrictEqual({ linearStrategy: 'largest-offcut' });
  });

  it('keeps a saved Simplest Cutting for Sheet', () => {
    expect(
      chosenSettings({ version: 2, cutOptimizer: { sheet: { strategy: 'simplest-cutting' } } }),
    ).toStrictEqual({ sheetStrategy: 'simplest-cutting' });
  });

  it.each([
    ['unknown', 'cheapest'],
    ['a number', 1],
    ['null', null],
  ])('ignores a saved Sheet Strategy that is %s', (_description, strategy) => {
    expect(
      chosenSettings({ version: 2, cutOptimizer: { sheet: { strategy, trimMillimetres: 4 } } }),
    ).toStrictEqual({ sheet: { trimMillimetres: 4 } });
  });

  it('ignores a saved Linear Strategy that is not offered for Linear', () => {
    expect(
      chosenSettings({ version: 2, cutOptimizer: { linear: { strategy: 'simplest-cutting' } } }),
    ).toStrictEqual({});
  });

  it('does not save a Strategy that is not offered for the Cutting Type', () => {
    expect(
      settingsDocument({
        linearStrategy: 'simplest-cutting' as never,
        sheetStrategy: 'cheapest' as never,
      }),
    ).toStrictEqual({ version: 2 });
  });

  it('still reads a document saved without Strategies', () => {
    expect(
      chosenSettings({ version: 2, cutOptimizer: { linear: { kerfMillimetres: 2 } } }),
    ).toStrictEqual({ linear: { kerfMillimetres: 2 } });
  });
});

describe('isUnitSystem', () => {
  it.each(['metric', 'imperial'])('accepts %s', (value) => {
    expect(isUnitSystem(value)).toBe(true);
  });

  it.each(['Metric', '', undefined, 1])('rejects %s', (value) => {
    expect(isUnitSystem(value)).toBe(false);
  });
});

describe('isImperialPrecision', () => {
  it.each([8, 16, 32, 64])('accepts %i', (value) => {
    expect(isImperialPrecision(value)).toBe(true);
  });

  it.each([0, -16, 4, 12, 128, 16.5, Number.NaN, '16'])('rejects %s', (value) => {
    expect(isImperialPrecision(value)).toBe(false);
  });
});

describe('isSettingLength', () => {
  it.each([0, 2.5, 3000])('accepts %s millimetres', (value) => {
    expect(isSettingLength(value)).toBe(true);
  });

  it.each([-0.1, -1, Number.NaN, Number.POSITIVE_INFINITY, '3', null])('rejects %s', (value) => {
    expect(isSettingLength(value)).toBe(false);
  });
});
