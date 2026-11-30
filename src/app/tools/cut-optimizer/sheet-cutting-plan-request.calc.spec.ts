import type { SheetCuttingPlanRequestTexts } from './cutting-plan-request.calc';
import { readSheetCuttingPlanRequest } from './cutting-plan-request.calc';
import type { SheetJobSettingsTexts } from './job-settings.calc';
import type { SheetCutListEntryTexts } from './sheet-cut-list-entry.calc';
import type { SheetStockEntryTexts } from './sheet-stock-entry.calc';

const JOB: SheetJobSettingsTexts = {
  kerf: '3 mm',
  trim: '10 mm',
  minimumOffcutLength: '300 mm',
  minimumOffcutWidth: '200 mm',
};

function sheet(length: string, width: string, quantity = ''): SheetStockEntryTexts {
  return { length, width, quantity };
}

/** A Part typed as `[length, width, quantity]`, unnamed and free to turn unless told otherwise. */
function part(
  [length, width, quantity]: readonly [string, string, string],
  more: Partial<SheetCutListEntryTexts> = {},
): SheetCutListEntryTexts {
  return { name: '', length, width, quantity, followsGrain: false, ...more };
}

function texts(
  overrides: Partial<SheetCuttingPlanRequestTexts> = {},
): SheetCuttingPlanRequestTexts {
  return {
    stock: [sheet('2440', '1220', '2')],
    cutList: [part(['720', '560', '2'], { name: 'side' })],
    jobSettings: JOB,
    strategy: 'fewest-stock',
    ...overrides,
  };
}

describe('readSheetCuttingPlanRequest', () => {
  it('reads valid Stock, Cut List and job settings into the Sheet engine input, in millimetres', () => {
    expect(
      readSheetCuttingPlanRequest(
        texts({
          stock: [sheet('2440', '1220', '2'), sheet('2.8 m', '2070 mm')],
          cutList: [
            part(['720', '560', '2'], { name: ' side ', followsGrain: true }),
            part(['40 cm', '30 cm', '1']),
          ],
        }),
        'metric',
      ),
    ).toEqual({
      ok: true,
      input: {
        stock: [
          { lengthMillimetres: 2440, widthMillimetres: 1220, quantity: 2 },
          { lengthMillimetres: 2800, widthMillimetres: 2070 },
        ],
        cutList: [
          {
            name: 'side',
            lengthMillimetres: 720,
            widthMillimetres: 560,
            quantity: 2,
            followsGrain: true,
          },
          { lengthMillimetres: 400, widthMillimetres: 300, quantity: 1, followsGrain: false },
        ],
        settings: {
          kerfMillimetres: 3,
          trimMillimetres: 10,
          minimumOffcutLengthMillimetres: 300,
          minimumOffcutWidthMillimetres: 200,
          strategy: 'fewest-stock',
        },
      },
    });
  });

  it('reads bare numbers in the preferred Unit System', () => {
    const request = readSheetCuttingPlanRequest(
      texts({
        stock: [sheet('50', '20')],
        cutList: [part(['10', '5', '1'])],
        jobSettings: { kerf: '1/8', trim: '0', minimumOffcutLength: '5', minimumOffcutWidth: '2' },
      }),
      'imperial',
    );

    expect(request).toEqual({
      ok: true,
      input: {
        stock: [{ lengthMillimetres: 1270, widthMillimetres: 508 }],
        cutList: [
          { lengthMillimetres: 254, widthMillimetres: 127, quantity: 1, followsGrain: false },
        ],
        settings: {
          kerfMillimetres: 3.175,
          trimMillimetres: 0,
          minimumOffcutLengthMillimetres: 127,
          minimumOffcutWidthMillimetres: 50.8,
          strategy: 'fewest-stock',
        },
      },
    });
  });

  it('leaves out entries that are completely blank, even a blank Part that Follows Grain', () => {
    const typedStock = { id: 3, ...sheet('2440', '1220') };
    const request = readSheetCuttingPlanRequest(
      texts({
        stock: [sheet(' ', ''), typedStock],
        cutList: [
          part(['', '', ''], { name: '  ', followsGrain: true }),
          part(['720', '560', '2']),
        ],
      }),
      'metric',
    );

    expect(request.ok && [request.input.stock, request.input.cutList]).toEqual([
      [{ lengthMillimetres: 2440, widthMillimetres: 1220 }],
      [{ lengthMillimetres: 720, widthMillimetres: 560, quantity: 2, followsGrain: false }],
    ]);
  });

  it.each([
    ['an unreadable Stock Width', texts({ stock: [sheet('2440', 'wide')] })],
    ['a Stock Length of zero', texts({ stock: [sheet('0', '1220')] })],
    ['a Part Width of zero', texts({ cutList: [part(['720', '0', '2'])] })],
    ['a Part quantity that is not whole', texts({ cutList: [part(['720', '560', '1.5'])] })],
    ['a negative Kerf', texts({ jobSettings: { ...JOB, kerf: '-1' } })],
    ['an empty minimum Offcut Width', texts({ jobSettings: { ...JOB, minimumOffcutWidth: '' } })],
  ])('is blocked by invalid fields with %s', (_, input) => {
    expect(readSheetCuttingPlanRequest(input, 'metric')).toEqual({
      ok: false,
      reason: 'invalid-fields',
    });
  });

  it.each([
    ['a Stock with a Length but no Width', texts({ stock: [sheet('2440', '')] })],
    ['a Part with a name only', texts({ cutList: [part(['', '', ''], { name: 'side' })] })],
    ['a Part with no Width', texts({ cutList: [part(['720', '', '2'])] })],
    ['a Part with no quantity', texts({ cutList: [part(['720', '560', ''])] })],
  ])('is blocked by incomplete entries with %s', (_, input) => {
    expect(readSheetCuttingPlanRequest(input, 'metric')).toEqual({
      ok: false,
      reason: 'incomplete-entries',
    });
  });

  it('reports invalid fields before incomplete entries', () => {
    expect(
      readSheetCuttingPlanRequest(
        texts({ stock: [sheet('2440', ''), sheet('abc', '1220')] }),
        'metric',
      ),
    ).toEqual({ ok: false, reason: 'invalid-fields' });
  });

  it.each([
    ['no Stock', texts({ stock: [] })],
    ['only blank Parts', texts({ cutList: [part(['', '', ''])] })],
  ])('is blocked by missing entries with %s', (_, input) => {
    expect(readSheetCuttingPlanRequest(input, 'metric')).toEqual({
      ok: false,
      reason: 'missing-entries',
    });
  });

  it('reports incomplete entries before missing ones', () => {
    expect(
      readSheetCuttingPlanRequest(texts({ stock: [sheet('2440', '')], cutList: [] }), 'metric'),
    ).toEqual({ ok: false, reason: 'incomplete-entries' });
  });
});
