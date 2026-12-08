import type { JobToSave, SavedJob } from './job-document.calc';
import { jobDocument, savedJob } from './job-document.calc';

/** A Linear Job as the document of version 1 keeps it. */
const linearDocument = {
  version: 1,
  unitSystem: 'metric',
  cuttingType: 'linear',
  stock: [
    { length: '2400', quantity: '' },
    { length: 'long', quantity: '0' },
  ],
  cutList: [{ name: 'leg', length: '720 mm', quantity: '4' }],
  jobSettings: { kerf: '2.5 mm', trim: '' },
  strategy: 'largest-offcut',
  cuttingPlanUpToDate: true,
} as const;

const linearJob = {
  unitSystem: 'metric',
  cuttingType: 'linear',
  stock: [
    { length: '2400', quantity: '' },
    { length: 'long', quantity: '0' },
  ],
  cutList: [{ name: 'leg', length: '720 mm', quantity: '4' }],
  jobSettings: { kerf: '2.5 mm', trim: '' },
  strategy: 'largest-offcut',
  cuttingPlanUpToDate: true,
} as const satisfies JobToSave & SavedJob;

/** A Sheet Job as the document of version 1 keeps it. */
const sheetDocument = {
  version: 1,
  unitSystem: 'imperial',
  cuttingType: 'sheet',
  stock: [{ length: '96"', width: '48"', quantity: '2' }],
  cutList: [
    { name: 'side', length: '30"', width: '22"', quantity: '2', followsGrain: true },
    { name: '', length: '', width: '', quantity: '', followsGrain: false },
  ],
  jobSettings: { minimumOffcutWidth: '6"' },
  strategy: 'simplest-cutting',
  cuttingPlanUpToDate: false,
} as const;

const emptyStock = { length: '', quantity: '' };
const emptyPart = { name: '', length: '', quantity: '' };
const emptySheetStock = { length: '', width: '', quantity: '' };
const emptySheetPart = { name: '', length: '', width: '', quantity: '', followsGrain: false };

describe('jobDocument', () => {
  it('keeps a Linear Job as typed, without the ids the page gives its entries', () => {
    const stock = [
      { id: 1, length: '2400', quantity: '' },
      { id: 4, length: 'long', quantity: '0' },
    ];
    const cutList = [{ id: 2, name: 'leg', length: '720 mm', quantity: '4' }];

    expect(jobDocument({ ...linearJob, stock, cutList })).toEqual(linearDocument);
  });

  it('keeps a Sheet Job as typed, with whether each Part Follows Grain', () => {
    const stock = [{ id: 1, length: '96"', width: '48"', quantity: '2' }];
    const cutList = [
      { id: 1, name: 'side', length: '30"', width: '22"', quantity: '2', followsGrain: true },
      { id: 2, ...emptySheetPart },
    ];

    expect(
      jobDocument({
        unitSystem: 'imperial',
        cuttingType: 'sheet',
        stock,
        cutList,
        jobSettings: { minimumOffcutWidth: '6"' },
        strategy: 'simplest-cutting',
        cuttingPlanUpToDate: false,
      }),
    ).toEqual(sheetDocument);
  });

  it('leaves out a job setting the Cutting Type does not have', () => {
    expect(
      jobDocument({ ...linearJob, jobSettings: { kerf: '3', minimumOffcutWidth: '100' } }),
    ).toMatchObject({ jobSettings: { kerf: '3' } });
  });
});

describe('savedJob', () => {
  it('reads back a Linear Job', () => {
    expect(savedJob(linearDocument)).toEqual(linearJob);
  });

  it('reads back a Sheet Job', () => {
    expect(savedJob(sheetDocument)).toEqual({
      unitSystem: 'imperial',
      cuttingType: 'sheet',
      stock: [{ length: '96"', width: '48"', quantity: '2' }],
      cutList: [
        { name: 'side', length: '30"', width: '22"', quantity: '2', followsGrain: true },
        emptySheetPart,
      ],
      jobSettings: { minimumOffcutWidth: '6"' },
      strategy: 'simplest-cutting',
      cuttingPlanUpToDate: false,
    });
  });

  it('reads back what jobDocument wrote', () => {
    expect(savedJob(JSON.parse(JSON.stringify(jobDocument(linearJob))))).toEqual(linearJob);
  });

  it.each<[string, unknown]>([
    ['nothing saved', undefined],
    ['null', null],
    ['a string', 'a job'],
    ['a list', [linearDocument]],
    ['no version', { ...linearDocument, version: undefined }],
    ['an unknown version', { ...linearDocument, version: 2 }],
    ['a version that is text', { ...linearDocument, version: '1' }],
  ])('gives no Job for %s', (_, saved) => {
    expect(savedJob(saved)).toBeUndefined();
  });

  it.each<[string, unknown]>([
    ['missing', undefined],
    ['unknown', 'curved'],
  ])(
    'gives no Job when the Cutting Type, which gives the entries their meaning, is %s',
    (_, cuttingType) => {
      expect(savedJob({ ...linearDocument, cuttingType })).toBeUndefined();
    },
  );

  describe('drops an invalid field and keeps the others', () => {
    it.each<[string, unknown]>([
      ['missing', undefined],
      ['unknown', 'nautical'],
    ])('a Unit System that is %s', (_, unitSystem) => {
      const { unitSystem: _dropped, ...rest } = linearJob;

      expect(savedJob({ ...linearDocument, unitSystem })).toEqual(rest);
    });

    it.each<[string, unknown]>([
      ['missing', undefined],
      ['unknown', 'cheapest'],
      ['only a Sheet Job offers', 'simplest-cutting'],
    ])('a Linear Strategy that is %s', (_, strategy) => {
      const { strategy: _dropped, ...rest } = linearJob;

      expect(savedJob({ ...linearDocument, strategy })).toEqual(rest);
    });

    it('a Sheet Strategy that is unknown', () => {
      expect(savedJob({ ...sheetDocument, strategy: 'cheapest' })).not.toHaveProperty('strategy');
    });

    it.each<[string, unknown]>([
      ['missing', undefined],
      ['not true or false', 'yes'],
    ])(
      'whether the Cutting Plan was up to date, %s, as not up to date',
      (_, cuttingPlanUpToDate) => {
        expect(savedJob({ ...linearDocument, cuttingPlanUpToDate })).toEqual({
          ...linearJob,
          cuttingPlanUpToDate: false,
        });
      },
    );

    it.each<[string, unknown]>([
      ['missing', undefined],
      ['not a group', ['2.5 mm']],
      ['null', null],
    ])('job settings that are %s, so they all follow the defaults', (_, jobSettings) => {
      expect(savedJob({ ...linearDocument, jobSettings })).toEqual({
        ...linearJob,
        jobSettings: {},
      });
    });

    it('a job setting that is not text, keeping the other job settings', () => {
      expect(
        savedJob({ ...linearDocument, jobSettings: { kerf: 2.5, trim: '1 mm' } })?.jobSettings,
      ).toEqual({ trim: '1 mm' });
    });

    it('a job setting the Cutting Type does not have, and anything that is not a job setting', () => {
      expect(
        savedJob({
          ...linearDocument,
          jobSettings: { kerf: '3', minimumOffcutWidth: '100', colour: 'red' },
        })?.jobSettings,
      ).toEqual({ kerf: '3' });
      expect(
        savedJob({
          ...sheetDocument,
          jobSettings: {
            kerf: '1/8"',
            trim: '0',
            minimumOffcutLength: '12"',
            minimumOffcutWidth: '6"',
            colour: 'red',
          },
        })?.jobSettings,
      ).toEqual({
        kerf: '1/8"',
        trim: '0',
        minimumOffcutLength: '12"',
        minimumOffcutWidth: '6"',
      });
    });
  });

  describe('the entries', () => {
    it.each<[string, unknown]>([
      ['a missing text', { quantity: '' }],
      ['a text that is a number', { length: 2400, quantity: '' }],
      ['null', null],
      ['a string', '2400'],
    ])('drops a Stock entry with %s and keeps the others', (_, invalid) => {
      expect(
        savedJob({ ...linearDocument, stock: [invalid, { length: '2400', quantity: '1' }] }),
      ).toMatchObject({ stock: [{ length: '2400', quantity: '1' }] });
    });

    it('drops a Part with a missing name, keeping the others', () => {
      expect(
        savedJob({
          ...linearDocument,
          cutList: [
            { length: '720', quantity: '2' },
            { name: '', length: '300', quantity: '1' },
          ],
        }),
      ).toMatchObject({ cutList: [{ name: '', length: '300', quantity: '1' }] });
    });

    it('leaves out anything an entry holds that is not typed', () => {
      expect(
        savedJob({ ...linearDocument, stock: [{ id: 7, length: '2400', quantity: '', x: 1 }] })
          ?.stock,
      ).toEqual([{ length: '2400', quantity: '' }]);
    });

    it.each<[string, unknown]>([
      ['no Width', { length: '96"', quantity: '' }],
      ['a Width that is not text', { length: '96"', width: 48, quantity: '' }],
    ])('drops a Sheet Stock entry with %s', (_, invalid) => {
      expect(savedJob({ ...sheetDocument, stock: [invalid] })).toMatchObject({
        stock: [emptySheetStock],
      });
    });

    it.each<[string, unknown]>([
      ['no Follows Grain', { name: '', length: '30"', width: '22"', quantity: '1' }],
      [
        'a Follows Grain that is not true or false',
        { name: '', length: '30"', width: '22"', quantity: '1', followsGrain: 'yes' },
      ],
      ['no Width', { name: '', length: '30"', quantity: '1', followsGrain: true }],
      ['no name', { length: '30"', width: '22"', quantity: '1', followsGrain: true }],
    ])('drops a Sheet Part with %s', (_, invalid) => {
      expect(savedJob({ ...sheetDocument, cutList: [invalid] })).toMatchObject({
        cutList: [emptySheetPart],
      });
    });

    it('gives one empty entry to each list whose entries are all invalid', () => {
      expect(savedJob({ ...linearDocument, stock: [null, 3], cutList: [{ length: 720 }] })).toEqual(
        { ...linearJob, stock: [emptyStock], cutList: [emptyPart] },
      );
    });

    it.each<[string, unknown]>([
      ['missing', undefined],
      ['not a list', { length: '2400', quantity: '' }],
      ['an empty list', []],
    ])('gives one empty entry to a list that is %s', (_, list) => {
      expect(savedJob({ ...linearDocument, stock: list, cutList: list })).toEqual({
        ...linearJob,
        stock: [emptyStock],
        cutList: [emptyPart],
      });
      expect(savedJob({ ...sheetDocument, stock: list, cutList: list })).toMatchObject({
        stock: [emptySheetStock],
        cutList: [emptySheetPart],
      });
    });
  });
});
