import { TestBed } from '@angular/core/testing';
import { SettingsStore } from '../../core/settings/settings-store';
import { FakeJobStorage, provideFakeJobStorage } from '../../../testing/fake-job-storage';
import { translocoTesting } from '../../../testing/transloco-testing';
import type { CutOptimizerInput } from './cut-optimizer.calc';
import { planCuts } from './cut-optimizer.calc';
import { CutOptimizerStore } from './cut-optimizer.store';
import { JobStorage } from './job-storage';
import { LocalJobStorage } from './local-job-storage';
import type { SheetCutOptimizerInput } from './sheet-cutting.calc';
import { planSheetCuts } from './sheet-cutting.calc';

/** Two 720 mm legs from one 2400 mm Stock. */
const legs: CutOptimizerInput = {
  stock: [{ lengthMillimetres: 2400 }],
  cutList: [{ name: 'leg', lengthMillimetres: 720, quantity: 2 }],
  settings: {
    kerfMillimetres: 3,
    trimMillimetres: 0,
    minimumOffcutLengthMillimetres: 300,
    strategy: 'fewest-stock',
  },
};

describe('CutOptimizerStore', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [translocoTesting()] });
  });

  it('starts with one empty Stock entry, one empty Part, the defaults and no Cutting Plan', () => {
    const store = TestBed.inject(CutOptimizerStore);

    expect({
      stock: store.stock(),
      cutList: store.cutList(),
      jobSettingsEdits: store.jobSettingsEdits(),
      strategy: store.strategy(),
      generated: store.generated(),
    }).toEqual({
      stock: [{ id: 1, length: '', quantity: '' }],
      cutList: [{ id: 1, name: '', length: '', quantity: '' }],
      jobSettingsEdits: {},
      strategy: 'fewest-stock',
      generated: undefined,
    });
  });

  it('keeps the Stock, the Cut List and the job settings changed in this job', () => {
    const store = TestBed.inject(CutOptimizerStore);

    store.setStock([
      { id: 1, length: '2400', quantity: '' },
      { id: 3, length: '1200 mm', quantity: '2' },
    ]);
    store.setCutList([{ id: 2, name: 'leg', length: '720', quantity: '4' }]);
    store.setJobSettingsEdits({ kerf: '2.5 mm' });

    expect({
      stock: store.stock(),
      cutList: store.cutList(),
      jobSettingsEdits: store.jobSettingsEdits(),
    }).toEqual({
      stock: [
        { id: 1, length: '2400', quantity: '' },
        { id: 3, length: '1200 mm', quantity: '2' },
      ],
      cutList: [{ id: 2, name: 'leg', length: '720', quantity: '4' }],
      jobSettingsEdits: { kerf: '2.5 mm' },
    });
  });

  it('keeps the last Cutting Plan with the input it was generated from', () => {
    const store = TestBed.inject(CutOptimizerStore);
    const plan = planCuts(legs);

    store.keepCuttingPlan(plan, legs, store.inputSnapshot());

    expect(store.generated()).toMatchObject({ cuttingType: 'linear', plan, input: legs });
  });

  describe('when the Unit System changes', () => {
    function metricStore(): { store: CutOptimizerStore; settings: SettingsStore } {
      const settings = TestBed.inject(SettingsStore);
      settings.setUnitSystem('metric');
      settings.setImperialPrecision(16);
      return { store: TestBed.inject(CutOptimizerStore), settings };
    }

    it('converts the Stock, the Cut List and the job settings changed in a Linear job', () => {
      const { store, settings } = metricStore();
      store.setStock([{ id: 1, length: '2440', quantity: '' }]);
      store.setCutList([{ id: 2, name: 'leg', length: '600', quantity: '2' }]);
      store.setJobSettingsEdits({ kerf: '3.2' });

      settings.setUnitSystem('imperial');

      expect({
        stock: store.stock(),
        cutList: store.cutList(),
        jobSettingsEdits: store.jobSettingsEdits(),
      }).toEqual({
        // 2440 mm = 96.063" and 600 mm = 23.622", to the nearest 1/16"; 3.2 mm = 0.126", so 1/8".
        stock: [{ id: 1, length: '96 1/16"', quantity: '' }],
        cutList: [{ id: 2, name: 'leg', length: '23 5/8"', quantity: '2' }],
        jobSettingsEdits: { kerf: '1/8"' },
      });
    });

    it('converts the Stock and the Cut List of a Sheet job', () => {
      const { store, settings } = metricStore();
      store.startJob('sheet');
      store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '3' }]);
      store.setSheetCutList([
        { id: 2, name: 'side', length: '600', width: 'wide', quantity: '2', followsGrain: true },
      ]);

      settings.setUnitSystem('imperial');

      expect({ sheetStock: store.sheetStock(), sheetCutList: store.sheetCutList() }).toEqual({
        // 1220 mm = 48.031", to the nearest 1/16"; `wide` is not a length, so it stays.
        sheetStock: [{ id: 1, length: '96 1/16"', width: '48 1/16"', quantity: '3' }],
        sheetCutList: [
          {
            id: 2,
            name: 'side',
            length: '23 5/8"',
            width: 'wide',
            quantity: '2',
            followsGrain: true,
          },
        ],
      });
    });

    it('writes the lengths at the Imperial precision and in the language chosen in Settings', () => {
      const { store, settings } = metricStore();
      settings.setImperialPrecision(8);
      settings.setLanguage('es');
      store.setStock([{ id: 1, length: '2440', quantity: '' }]);
      settings.setUnitSystem('imperial');
      // 2440 mm = 96.063" = 768.5 eighths, so 96 1/8" (it would be 96 1/16" at 1/16").
      expect(store.stock()).toEqual([{ id: 1, length: '96 1/8"', quantity: '' }]);
      store.setCutList([{ id: 2, name: '', length: '23 5/8', quantity: '1' }]);

      settings.setUnitSystem('metric');

      // 23 5/8" = 600.075 mm, with the Spanish decimal comma.
      expect(store.cutList()).toEqual([{ id: 2, name: '', length: '600,1 mm', quantity: '1' }]);
    });

    it('leaves the Job and its Cutting Plan alone when only the precision or the language changes afterwards', () => {
      const { store, settings } = metricStore();
      store.setStock([{ id: 1, length: '2440', quantity: '' }]);
      settings.setUnitSystem('imperial');
      store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());

      settings.setImperialPrecision(8);
      settings.setLanguage('es');

      expect({ stock: store.stock(), outOfDate: store.outOfDate() }).toEqual({
        stock: [{ id: 1, length: '96 1/16"', quantity: '' }],
        outOfDate: false,
      });
    });

    it('converts lengths converted before, and those typed since, when it changes back', () => {
      const { store, settings } = metricStore();
      store.setStock([{ id: 1, length: '2440', quantity: '' }]);
      settings.setUnitSystem('imperial');
      expect(store.stock()).toEqual([{ id: 1, length: '96 1/16"', quantity: '' }]);
      store.setCutList([{ id: 2, name: '', length: '24', quantity: '1' }]);

      settings.setUnitSystem('metric');

      expect({ stock: store.stock(), cutList: store.cutList() }).toEqual({
        // 96 1/16" = 2439.9875 mm and 24" = 609.6 mm, to the nearest tenth of a millimetre.
        stock: [{ id: 1, length: '2440 mm', quantity: '' }],
        cutList: [{ id: 2, name: '', length: '609.6 mm', quantity: '1' }],
      });
    });
  });

  describe('out of date', () => {
    function withPlan(): CutOptimizerStore {
      const store = TestBed.inject(CutOptimizerStore);
      store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());
      return store;
    }

    it('is not out of date with no Cutting Plan', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);

      expect(store.outOfDate()).toBe(false);
    });

    it('is up to date right after a Cutting Plan is kept', () => {
      expect(withPlan().outOfDate()).toBe(false);
    });

    it.each<[string, (store: CutOptimizerStore) => void]>([
      [
        'the Stock',
        (store): void => {
          store.setStock([{ id: 1, length: '1200', quantity: '' }]);
        },
      ],
      [
        'the Cut List',
        (store): void => {
          store.setCutList([{ id: 1, name: '', length: '300', quantity: '1' }]);
        },
      ],
      [
        'a job setting',
        (store): void => {
          store.setJobSettingsEdits({ kerf: '4' });
        },
      ],
      [
        'the Strategy',
        (store): void => {
          store.setStrategy('largest-offcut');
        },
      ],
      [
        'a default',
        (): void => {
          TestBed.inject(SettingsStore).setCutOptimizerKerf(2);
        },
      ],
      [
        'the Unit System',
        (): void => {
          TestBed.inject(SettingsStore).setUnitSystem('imperial');
        },
      ],
    ])('is out of date once %s changes', (_, change): void => {
      TestBed.inject(SettingsStore).setUnitSystem('metric');
      const store = withPlan();

      change(store);

      expect(store.outOfDate()).toBe(true);
    });

    it('stays up to date when only the Imperial precision changes, since it only changes how lengths are shown', () => {
      const store = withPlan();

      TestBed.inject(SettingsStore).setImperialPrecision(8);

      expect(store.outOfDate()).toBe(false);
    });

    it('is out of date when the input changed while the plan was built', () => {
      const store = TestBed.inject(CutOptimizerStore);
      const generatedFrom = store.inputSnapshot();
      store.setJobSettingsEdits({ kerf: '4' });

      store.keepCuttingPlan(planCuts(legs), legs, generatedFrom);

      expect(store.outOfDate()).toBe(true);
    });

    it('is not out of date once the Cutting Plan is dropped', () => {
      const store = withPlan();
      store.setStock([{ id: 1, length: '1200', quantity: '' }]);

      store.dropCuttingPlan();

      expect([store.generated(), store.outOfDate()]).toEqual([undefined, false]);
    });
  });

  describe('a Sheet Cutting Plan', () => {
    /** A 720 × 560 mm side from one 2440 × 1220 mm sheet. */
    const side: SheetCutOptimizerInput = {
      stock: [{ lengthMillimetres: 2440, widthMillimetres: 1220 }],
      cutList: [{ lengthMillimetres: 720, widthMillimetres: 560, quantity: 1, followsGrain: true }],
      settings: {
        kerfMillimetres: 3,
        trimMillimetres: 10,
        minimumOffcutLengthMillimetres: 300,
        minimumOffcutWidthMillimetres: 200,
        strategy: 'fewest-stock',
      },
    };

    function withSheetPlan(plan = planSheetCuts(side)): CutOptimizerStore {
      TestBed.inject(SettingsStore).setUnitSystem('metric');
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');
      store.keepSheetCuttingPlan(plan, side, store.inputSnapshot());
      return store;
    }

    it('is kept as a Sheet plan with the input it was generated from', () => {
      const plan = planSheetCuts(side);
      const store = withSheetPlan(plan);

      expect(store.generated()?.cuttingType).toBe('sheet');
      expect(store.generated()?.plan).toBe(plan);
      expect(store.generated()?.input).toBe(side);
      expect(store.outOfDate()).toBe(false);
    });

    it.each<[string, (store: CutOptimizerStore) => void]>([
      [
        'the Sheet Stock',
        (store): void => {
          store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '' }]);
        },
      ],
      [
        'the Sheet Cut List',
        (store): void => {
          store.setSheetCutList([
            { id: 1, name: '', length: '720', width: '560', quantity: '1', followsGrain: false },
          ]);
        },
      ],
      [
        'a job setting',
        (store): void => {
          store.setJobSettingsEdits({ minimumOffcutWidth: '250' });
        },
      ],
      [
        'a Sheet default',
        (): void => {
          TestBed.inject(SettingsStore).setSheetCutOptimizerDefault('minimumOffcutWidth', 150);
        },
      ],
    ])('is out of date once %s changes', (_, change): void => {
      const store = withSheetPlan();

      change(store);

      expect(store.outOfDate()).toBe(true);
    });

    it('stays up to date when a Linear default changes, since a Sheet job does not use it', () => {
      const store = withSheetPlan();

      TestBed.inject(SettingsStore).setCutOptimizerKerf(2);

      expect(store.outOfDate()).toBe(false);
    });

    it('is gone once a new job starts', () => {
      const store = withSheetPlan();

      store.startJob('linear');

      expect(store.generated()).toBeUndefined();
    });
  });

  describe('Cutting Type', () => {
    it('starts on Linear when none was chosen before', () => {
      expect(TestBed.inject(CutOptimizerStore).cuttingType()).toBe('linear');
    });

    it('starts on the Cutting Type chosen last, with one empty Sheet Stock entry and Part', () => {
      TestBed.inject(SettingsStore).setCuttingType('sheet');

      const store = TestBed.inject(CutOptimizerStore);

      expect({
        cuttingType: store.cuttingType(),
        sheetStock: store.sheetStock(),
        sheetCutList: store.sheetCutList(),
      }).toEqual({
        cuttingType: 'sheet',
        sheetStock: [{ id: 1, length: '', width: '', quantity: '' }],
        sheetCutList: [
          { id: 1, name: '', length: '', width: '', quantity: '', followsGrain: false },
        ],
      });
    });

    it('keeps the Sheet Stock and Cut List as typed', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');

      store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '2' }]);
      store.setSheetCutList([
        { id: 1, name: 'side', length: '720', width: '560', quantity: '2', followsGrain: true },
      ]);

      expect([store.sheetStock(), store.sheetCutList()]).toEqual([
        [{ id: 1, length: '2440', width: '1220', quantity: '2' }],
        [{ id: 1, name: 'side', length: '720', width: '560', quantity: '2', followsGrain: true }],
      ]);
    });

    it('starts a new job on the Cutting Type chosen, and remembers it for the next visit', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);
      store.setCutList([{ id: 2, name: 'leg', length: '720', quantity: '2' }]);
      store.setJobSettingsEdits({ kerf: '2' });
      store.setStrategy('largest-offcut');
      store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());

      store.startJob('sheet');

      expect({
        cuttingType: store.cuttingType(),
        stock: store.stock(),
        cutList: store.cutList(),
        jobSettingsEdits: store.jobSettingsEdits(),
        generated: store.generated(),
      }).toEqual({
        cuttingType: 'sheet',
        stock: [{ id: 1, length: '', quantity: '' }],
        cutList: [{ id: 1, name: '', length: '', quantity: '' }],
        jobSettingsEdits: {},
        generated: undefined,
      });
      expect(store.generated()).toBeUndefined();
      expect(TestBed.inject(SettingsStore).cuttingType()).toBe('sheet');
    });
  });

  describe('Strategy', () => {
    it('starts on Fewest Stock for both Cutting Types', () => {
      const store = TestBed.inject(CutOptimizerStore);

      expect([store.strategy(), store.sheetStrategy()]).toEqual(['fewest-stock', 'fewest-stock']);
    });

    it('starts on the Strategy last chosen for the Cutting Type', () => {
      TestBed.inject(SettingsStore).setLinearStrategy('largest-offcut');

      expect(TestBed.inject(CutOptimizerStore).strategy()).toBe('largest-offcut');
    });

    it('saves the Strategy chosen, and the next Job on that Cutting Type starts with it', () => {
      const store = TestBed.inject(CutOptimizerStore);

      store.setStrategy('largest-offcut');
      store.startJob('sheet');
      store.startJob('linear');

      expect(store.strategy()).toBe('largest-offcut');
      expect(TestBed.inject(SettingsStore).linearStrategy()).toBe('largest-offcut');
    });

    it('leaves the Sheet default alone when a Linear Strategy is chosen', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStrategy('largest-offcut');

      store.startJob('sheet');

      expect(store.sheetStrategy()).toBe('fewest-stock');
      expect(TestBed.inject(SettingsStore).sheetStrategy()).toBe('fewest-stock');
    });

    it('starts each new Job on the saved default, not on the Strategy of the Job before', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStrategy('largest-offcut');
      // Changed in another tab: only the saved default knows.
      TestBed.inject(SettingsStore).setLinearStrategy('fewest-stock');

      store.startJob('linear');

      expect(store.strategy()).toBe('fewest-stock');
    });
  });

  describe('Cutting Type, going back', () => {
    it('clears the Sheet job too when going back to Linear', () => {
      const store = TestBed.inject(CutOptimizerStore);
      // Typed before the Sheet job started: it must not come back with the new Linear job.
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);
      store.setCutList([{ id: 1, name: 'leg', length: '720', quantity: '2' }]);
      store.startJob('sheet');
      store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '' }]);
      store.setSheetCutList([
        { id: 1, name: '', length: '720', width: '560', quantity: '1', followsGrain: true },
      ]);
      store.setJobSettingsEdits({ minimumOffcutWidth: '100' });

      store.startJob('linear');

      expect({
        cuttingType: store.cuttingType(),
        stock: store.stock(),
        cutList: store.cutList(),
        sheetStock: store.sheetStock(),
        sheetCutList: store.sheetCutList(),
        jobSettingsEdits: store.jobSettingsEdits(),
      }).toEqual({
        cuttingType: 'linear',
        stock: [{ id: 1, length: '', quantity: '' }],
        cutList: [{ id: 1, name: '', length: '', quantity: '' }],
        sheetStock: [{ id: 1, length: '', width: '', quantity: '' }],
        sheetCutList: [
          { id: 1, name: '', length: '', width: '', quantity: '', followsGrain: false },
        ],
        jobSettingsEdits: {},
      });
      expect(TestBed.inject(SettingsStore).cuttingType()).toBe('linear');
    });

    it('does not follow a Cutting Type chosen in another tab, which would drop what is typed', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);

      TestBed.inject(SettingsStore).setCuttingType('sheet');

      expect(store.cuttingType()).toBe('linear');
      expect(store.stock()).toEqual([{ id: 1, length: '2400', quantity: '' }]);
    });
  });

  describe('has entries', () => {
    it('is false for a new job', () => {
      expect(TestBed.inject(CutOptimizerStore).hasEntries()).toBe(false);
    });

    it('is false while every entry is blank, whatever the job settings', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([
        { id: 1, length: ' ', quantity: '' },
        { id: 2, length: '', quantity: '' },
      ]);
      store.setJobSettingsEdits({ kerf: '5' });

      expect(store.hasEntries()).toBe(false);
    });

    it.each<[string, (store: CutOptimizerStore) => void]>([
      [
        'a Stock entry',
        (store): void => {
          store.setStock([{ id: 1, length: '', quantity: '2' }]);
        },
      ],
      [
        'a Part',
        (store): void => {
          store.setCutList([{ id: 1, name: 'leg', length: '', quantity: '' }]);
        },
      ],
    ])('is true once %s of a Linear job is typed', (_, change) => {
      const store = TestBed.inject(CutOptimizerStore);

      change(store);

      expect(store.hasEntries()).toBe(true);
    });

    it.each<[string, (store: CutOptimizerStore) => void]>([
      [
        'a Stock entry',
        (store): void => {
          store.setSheetStock([{ id: 1, length: '', width: '1220', quantity: '' }]);
        },
      ],
      [
        'a Part',
        (store): void => {
          store.setSheetCutList([
            { id: 1, name: '', length: '', width: '', quantity: '1', followsGrain: false },
          ]);
        },
      ],
    ])('is true once %s of a Sheet job is typed', (_, change) => {
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');

      change(store);

      expect(store.hasEntries()).toBe(true);
    });

    it('does not count a blank Sheet Part that only Follows Grain', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');

      store.setSheetCutList([
        { id: 1, name: '', length: '', width: '', quantity: '', followsGrain: true },
      ]);

      expect(store.hasEntries()).toBe(false);
    });
  });

  describe('Cut List entries', () => {
    it('counts the entries of the Linear Cut List that are not blank', () => {
      const store = TestBed.inject(CutOptimizerStore);
      expect(store.cutListEntryCount()).toBe(0);

      store.setCutList([
        { id: 1, name: 'leg', length: '', quantity: '' },
        { id: 2, name: ' ', length: '', quantity: '' },
        { id: 3, name: '', length: 'abc', quantity: '' },
      ]);

      expect(store.cutListEntryCount()).toBe(2);
    });

    it('counts the entries of the Sheet Cut List in a Sheet Job, not of the Linear one', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setCutList([{ id: 1, name: 'leg', length: '', quantity: '' }]);
      store.startJob('sheet');
      store.setCutList([{ id: 1, name: 'leg', length: '', quantity: '' }]);

      store.setSheetCutList([
        { id: 1, name: '', length: '', width: '', quantity: '', followsGrain: true },
        { id: 2, name: '', length: '', width: '300', quantity: '', followsGrain: false },
      ]);

      expect(store.cutListEntryCount()).toBe(1);
    });
  });

  describe('importing a Cut List', () => {
    it('replaces the Linear Cut List with the one read, and says how many entries it has', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setCutList([
        { id: 4, name: 'old', length: '100', quantity: '1' },
        { id: 7, name: 'older', length: '200', quantity: '1' },
      ]);

      const sheet = store.sheetCutList();

      const result = store.importCutList('Name\tLength\tQuantity\nleg\t720\t4\nrail\t60 cm\t');

      expect(result).toEqual({ state: 'imported', entries: 2, withErrors: false });
      expect(store.cutList()).toEqual([
        { id: 1, name: 'leg', length: '720', quantity: '4' },
        { id: 2, name: 'rail', length: '60 cm', quantity: '' },
      ]);
      expect(store.sheetCutList()).toBe(sheet);
    });

    it('reads decimal commas as typed, without errors', () => {
      const store = TestBed.inject(CutOptimizerStore);

      expect(store.importCutList('Nombre;Longitud\nbalda;2,5\nlistón;72,5 cm')).toEqual({
        state: 'imported',
        entries: 2,
        withErrors: false,
      });
    });

    it('replaces the Sheet Cut List in a Sheet Job and leaves the Linear one alone', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');
      const linear = store.cutList();

      const result = store.importCutList('Side;720;560;2;sí\nBack;700;500');

      expect(result).toEqual({ state: 'imported', entries: 2, withErrors: false });
      expect(store.sheetCutList()).toEqual([
        { id: 1, name: 'Side', length: '720', width: '560', quantity: '2', followsGrain: true },
        { id: 2, name: 'Back', length: '700', width: '500', quantity: '', followsGrain: false },
      ]);
      expect(store.cutList()).toBe(linear);
    });

    it.each([
      ['a Length that cannot be read', 'Name,Length\nrail,600\nleg,abc'],
      ['a Length that is not positive', 'Name,Length\nleg,0\nrail,600'],
      ['a quantity that is not a whole number', 'Name,Length,Quantity\nrail,600,1\nleg,720,1.5'],
    ])('says when one imported Linear entry has %s', (_, text) => {
      const store = TestBed.inject(CutOptimizerStore);

      expect(store.importCutList(text)).toEqual({
        state: 'imported',
        entries: 2,
        withErrors: true,
      });
    });

    it('says when an imported Sheet entry has a Width that cannot be read', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');

      expect(store.importCutList('Name,Length,Width\nside,720,wide\nback,700,500')).toEqual({
        state: 'imported',
        entries: 2,
        withErrors: true,
      });
    });

    it.each([
      ['imperial', false],
      ['metric', true],
    ] as const)('reads lengths in the current Unit System: %s', (unitSystem, withErrors) => {
      const store = TestBed.inject(CutOptimizerStore);
      TestBed.inject(SettingsStore).setUnitSystem(unitSystem);

      // A bare fraction is inches in Imperial and cannot be read in Metric.
      expect(store.importCutList('Name,Length\nleg,3 1/2')).toEqual({
        state: 'imported',
        entries: 1,
        withErrors,
      });
      expect(store.cutList()).toEqual([{ id: 1, name: 'leg', length: '3 1/2', quantity: '1' }]);
    });

    it.each([
      ['imperial', false],
      ['metric', true],
    ] as const)('reads Sheet Widths in the current Unit System: %s', (unitSystem, withErrors) => {
      const store = TestBed.inject(CutOptimizerStore);
      TestBed.inject(SettingsStore).setUnitSystem(unitSystem);
      store.startJob('sheet');

      expect(store.importCutList('Name,Length,Width\nside,720 mm,1/2')).toEqual({
        state: 'imported',
        entries: 1,
        withErrors,
      });
    });

    it.each([
      ['linear', 'Name,Quantity\nleg,2'],
      ['sheet', 'Name,Length,Quantity\nside,720,2'],
    ] as const)(
      'leaves a %s Cut List as it was when the text is unreadable',
      (cuttingType, text) => {
        const store = TestBed.inject(CutOptimizerStore);
        store.startJob(cuttingType);
        store.setCutList([{ id: 3, name: 'kept', length: '1', quantity: '1' }]);
        store.setSheetCutList([
          { id: 3, name: 'kept', length: '1', width: '1', quantity: '1', followsGrain: false },
        ]);
        const before = store.jobToSave();

        expect(store.importCutList(text)).toEqual({ state: 'unreadable' });
        expect(store.jobToSave()).toBe(before);
      },
    );

    it('changes nothing but the Cut List: not the Cutting Type, Stock, job settings or Settings', () => {
      const store = TestBed.inject(CutOptimizerStore);
      const settings = TestBed.inject(SettingsStore);
      const shownSettings = (): unknown => ({
        unitSystem: settings.unitSystem(),
        cuttingType: settings.cuttingType(),
        linearStrategy: settings.linearStrategy(),
        sheetStrategy: settings.sheetStrategy(),
        defaults: settings.cutOptimizerDefaults(),
        sheetDefaults: settings.sheetCutOptimizerDefaults(),
      });
      store.startJob('sheet');
      store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '2' }]);
      store.setJobSettingsEdits({ kerf: '4' });
      store.setSheetStrategy('simplest-cutting');
      const before = { job: store.jobToSave(), settings: shownSettings() };

      store.importCutList('Name,Length,Width\nside,720,560');

      expect({ job: store.jobToSave(), settings: shownSettings() }).toEqual({
        job: {
          ...before.job,
          cutList: [
            {
              id: 1,
              name: 'side',
              length: '720',
              width: '560',
              quantity: '1',
              followsGrain: false,
            },
          ],
        },
        settings: before.settings,
      });
    });

    it('makes the Cutting Plan out of date', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());

      store.importCutList('Name,Length\nleg,720');

      expect(store.outOfDate()).toBe(true);
    });
  });

  describe('saved in the browser', () => {
    /**
     * The store of a Cut Optimizer opened with `storage` holding what an earlier visit saved, on
     * Metric unless `chooseSettings` chooses otherwise before it opens.
     */
    function openWith(
      storage: JobStorage,
      chooseSettings: (settings: SettingsStore) => void = (): void => undefined,
    ): CutOptimizerStore {
      TestBed.configureTestingModule({ providers: [provideFakeJobStorage(storage)] });
      const settings = TestBed.inject(SettingsStore);
      settings.setUnitSystem('metric');
      chooseSettings(settings);
      return TestBed.inject(CutOptimizerStore);
    }

    /** What the store saved last, once the change has settled. */
    function lastSaved(storage: FakeJobStorage): unknown {
      TestBed.tick();
      return storage.lastSaved;
    }

    /** A Linear Job saved by an earlier visit, in millimetres. */
    const savedLinearJob = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [
        { length: '2400', quantity: '' },
        { length: 'long', quantity: '' },
      ],
      cutList: [{ name: 'leg', length: '720', quantity: '4' }],
      jobSettings: { kerf: '2.5' },
      strategy: 'largest-offcut',
      cuttingPlanUpToDate: false,
    } as const;

    /** A Sheet Job saved by an earlier visit, in millimetres. */
    const savedSheetJob = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'sheet',
      stock: [{ length: '2440', width: '1220', quantity: '2' }],
      cutList: [
        { name: 'side', length: '720', width: '560', quantity: '2', followsGrain: true },
        { name: '', length: '', width: '', quantity: '', followsGrain: false },
      ],
      jobSettings: { minimumOffcutWidth: '100' },
      strategy: 'simplest-cutting',
      cuttingPlanUpToDate: false,
    } as const;

    describe('restores', () => {
      it('a Linear Job as typed, with its Cutting Type winning over the one used last', () => {
        const store = openWith(new FakeJobStorage(savedLinearJob), (settings) => {
          settings.setCuttingType('sheet');
        });

        expect({
          cuttingType: store.cuttingType(),
          stock: store.stock(),
          cutList: store.cutList(),
          jobSettingsEdits: store.jobSettingsEdits(),
          strategy: store.strategy(),
          generated: store.generated(),
        }).toEqual({
          cuttingType: 'linear',
          stock: [
            { id: 1, length: '2400', quantity: '' },
            { id: 2, length: 'long', quantity: '' },
          ],
          cutList: [{ id: 1, name: 'leg', length: '720', quantity: '4' }],
          jobSettingsEdits: { kerf: '2.5' },
          strategy: 'largest-offcut',
          generated: undefined,
        });
      });

      it('a Sheet Job as typed, the Linear side starting empty on the Strategy chosen last', () => {
        const store = openWith(new FakeJobStorage(savedSheetJob), (settings) => {
          settings.setLinearStrategy('largest-offcut');
        });

        expect({
          cuttingType: store.cuttingType(),
          sheetStock: store.sheetStock(),
          sheetCutList: store.sheetCutList(),
          jobSettingsEdits: store.jobSettingsEdits(),
          sheetStrategy: store.sheetStrategy(),
          stock: store.stock(),
          cutList: store.cutList(),
          strategy: store.strategy(),
        }).toEqual({
          cuttingType: 'sheet',
          sheetStock: [{ id: 1, length: '2440', width: '1220', quantity: '2' }],
          sheetCutList: [
            { id: 1, name: 'side', length: '720', width: '560', quantity: '2', followsGrain: true },
            { id: 2, name: '', length: '', width: '', quantity: '', followsGrain: false },
          ],
          jobSettingsEdits: { minimumOffcutWidth: '100' },
          sheetStrategy: 'simplest-cutting',
          stock: [{ id: 1, length: '', quantity: '' }],
          cutList: [{ id: 1, name: '', length: '', quantity: '' }],
          strategy: 'largest-offcut',
        });
      });

      it('the Strategy chosen last for the Cutting Type when the saved one is invalid', () => {
        const store = openWith(
          new FakeJobStorage({ ...savedSheetJob, strategy: 'cheapest' }),
          (settings) => {
            settings.setSheetStrategy('largest-offcut');
          },
        );

        expect(store.sheetStrategy()).toBe('largest-offcut');
      });

      it('the lengths in the Unit System chosen since the Job was saved', () => {
        const store = openWith(new FakeJobStorage(savedLinearJob), (settings) => {
          settings.setUnitSystem('imperial');
          settings.setImperialPrecision(16);
        });

        expect({
          stock: store.stock(),
          cutList: store.cutList(),
          jobSettingsEdits: store.jobSettingsEdits(),
        }).toEqual({
          // 2400 mm = 94.488", 720 mm = 28.346" and 2.5 mm = 0.098" (1.6 sixteenths), to the
          // nearest 1/16".
          stock: [
            { id: 1, length: '94 1/2"', quantity: '' },
            { id: 2, length: 'long', quantity: '' },
          ],
          cutList: [{ id: 1, name: 'leg', length: '28 3/8"', quantity: '4' }],
          jobSettingsEdits: { kerf: '1/8"' },
        });
      });

      it.each<[string, unknown]>([
        ['nothing was saved', undefined],
        ['the saved Job cannot be read', 'not a job'],
        ['the saved Job has an unknown version', { ...savedLinearJob, version: 2 }],
      ])('a new Job on the Cutting Type used last when %s', (_, saved) => {
        const store = openWith(new FakeJobStorage(saved), (settings) => {
          settings.setCuttingType('sheet');
        });

        expect({
          cuttingType: store.cuttingType(),
          stock: store.stock(),
          sheetStock: store.sheetStock(),
          jobSettingsEdits: store.jobSettingsEdits(),
        }).toEqual({
          cuttingType: 'sheet',
          stock: [{ id: 1, length: '', quantity: '' }],
          sheetStock: [{ id: 1, length: '', width: '', quantity: '' }],
          jobSettingsEdits: {},
        });
      });

      it('the Job left in an earlier app, without its Cutting Plan', () => {
        const storage = new FakeJobStorage();
        const first = openWith(storage);
        first.setStock([{ id: 1, length: '2400', quantity: '' }]);
        first.setCutList([{ id: 3, name: 'leg', length: '720', quantity: '2' }]);
        first.setJobSettingsEdits({ trim: '10 mm' });
        first.keepCuttingPlan(planCuts(legs), legs, first.inputSnapshot());
        TestBed.tick();
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({ imports: [translocoTesting()] });

        const store = openWith(storage);

        expect({
          stock: store.stock(),
          cutList: store.cutList(),
          jobSettingsEdits: store.jobSettingsEdits(),
          generated: store.generated(),
        }).toEqual({
          stock: [{ id: 1, length: '2400', quantity: '' }],
          cutList: [{ id: 1, name: 'leg', length: '720', quantity: '2' }],
          jobSettingsEdits: { trim: '10 mm' },
          generated: undefined,
        });
      });
    });

    describe('saves', () => {
      it('every change, as typed: blank entries and entries with errors too', () => {
        const storage = new FakeJobStorage();
        const store = openWith(storage);

        store.setStock([
          { id: 1, length: '2400', quantity: '' },
          { id: 2, length: '', quantity: '' },
        ]);
        store.setCutList([{ id: 1, name: 'leg', length: 'long', quantity: '-1' }]);
        store.setJobSettingsEdits({ kerf: '' });
        store.setStrategy('largest-offcut');

        expect(lastSaved(storage)).toEqual({
          version: 1,
          unitSystem: 'metric',
          cuttingType: 'linear',
          stock: [
            { length: '2400', quantity: '' },
            { length: '', quantity: '' },
          ],
          cutList: [{ name: 'leg', length: 'long', quantity: '-1' }],
          jobSettings: { kerf: '' },
          strategy: 'largest-offcut',
          cuttingPlanUpToDate: false,
        });

        store.setCutList([{ id: 1, name: 'leg', length: '720', quantity: '2' }]);

        expect(lastSaved(storage)).toMatchObject({
          cutList: [{ name: 'leg', length: '720', quantity: '2' }],
        });
      });

      it('an imported Cut List', () => {
        const storage = new FakeJobStorage(savedLinearJob);
        const store = openWith(storage);

        store.importCutList('Name;Length;Quantity\nrail;60 cm;3');

        expect(lastSaved(storage)).toEqual({
          ...savedLinearJob,
          cutList: [{ name: 'rail', length: '60 cm', quantity: '3' }],
        });
      });

      it('a Sheet Job with its own Stock, Cut List and Strategy', () => {
        const storage = new FakeJobStorage();
        const store = openWith(storage);
        store.startJob('sheet');

        store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '2' }]);
        store.setSheetCutList([
          { id: 1, name: 'side', length: '720', width: '560', quantity: '2', followsGrain: true },
          { id: 2, name: '', length: '', width: '', quantity: '', followsGrain: false },
        ]);
        store.setJobSettingsEdits({ minimumOffcutWidth: '100' });
        store.setSheetStrategy('simplest-cutting');

        expect(lastSaved(storage)).toEqual(savedSheetJob);
      });

      it('the new Job when the Cutting Type changes', () => {
        const storage = new FakeJobStorage(savedLinearJob);
        const store = openWith(storage);

        store.startJob('sheet');

        expect(lastSaved(storage)).toEqual({
          version: 1,
          unitSystem: 'metric',
          cuttingType: 'sheet',
          stock: [{ length: '', width: '', quantity: '' }],
          cutList: [{ name: '', length: '', width: '', quantity: '', followsGrain: false }],
          jobSettings: {},
          strategy: 'fewest-stock',
          cuttingPlanUpToDate: false,
        });
      });

      it('an empty Job of the same Cutting Type on New Job, on the Strategy chosen last', () => {
        const storage = new FakeJobStorage({ ...savedSheetJob, cuttingPlanUpToDate: true });
        const store = openWith(storage, (settings) => {
          settings.setCuttingType('linear');
        });
        store.setSheetStrategy('largest-offcut');

        store.startNewJob();

        expect(store.cuttingType()).toBe('sheet');
        expect(lastSaved(storage)).toEqual({
          version: 1,
          unitSystem: 'metric',
          cuttingType: 'sheet',
          stock: [{ length: '', width: '', quantity: '' }],
          cutList: [{ name: '', length: '', width: '', quantity: '', followsGrain: false }],
          jobSettings: {},
          strategy: 'largest-offcut',
          cuttingPlanUpToDate: false,
        });
      });

      it('whether the Job has an up-to-date Cutting Plan, not the plan itself', () => {
        const storage = new FakeJobStorage();
        const store = openWith(storage);

        store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());
        const kept = lastSaved(storage);
        store.setStock([{ id: 1, length: '1200', quantity: '' }]);
        const edited = lastSaved(storage);

        expect(kept).toMatchObject({ cuttingPlanUpToDate: true });
        expect(kept).not.toHaveProperty('plan');
        expect(edited).toMatchObject({ cuttingPlanUpToDate: false });
      });

      it('the Cutting Plan as out of date once a default the Job follows changes', () => {
        const storage = new FakeJobStorage();
        const store = openWith(storage);
        store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());
        expect(lastSaved(storage)).toMatchObject({ cuttingPlanUpToDate: true });

        TestBed.inject(SettingsStore).setCutOptimizerKerf(2);

        expect(lastSaved(storage)).toMatchObject({ cuttingPlanUpToDate: false });
      });

      it('no Cutting Plan once it is dropped', () => {
        const storage = new FakeJobStorage();
        const store = openWith(storage);
        store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());
        expect(lastSaved(storage)).toMatchObject({ cuttingPlanUpToDate: true });

        store.dropCuttingPlan();

        expect(lastSaved(storage)).toMatchObject({ cuttingPlanUpToDate: false });
      });

      it('nothing when the Cut Optimizer opens, so a restored Job keeps its up-to-date Cutting Plan', () => {
        const saved = { ...savedLinearJob, cuttingPlanUpToDate: true };
        const storage = new FakeJobStorage(saved);
        openWith(storage);

        TestBed.tick();

        expect(storage.saves).toEqual([]);
        expect(storage.load()).toBe(saved);
      });

      it('nothing when the Cut Optimizer opens on a Job it cannot read, which is not lost', () => {
        const later = { ...savedLinearJob, version: 2 };
        const storage = new FakeJobStorage(later);
        openWith(storage);

        TestBed.tick();

        expect(storage.load()).toBe(later);
      });

      it('that a restored Job had an up-to-date Cutting Plan until the Job changes', () => {
        const storage = new FakeJobStorage({ ...savedLinearJob, cuttingPlanUpToDate: true });
        const store = openWith(storage);

        store.setStrategy('fewest-stock');

        expect(lastSaved(storage)).toMatchObject({ cuttingPlanUpToDate: false });
      });

      it('that a restored Job had an up-to-date Cutting Plan until a default it follows changes', () => {
        const storage = new FakeJobStorage({ ...savedLinearJob, cuttingPlanUpToDate: true });
        openWith(storage);

        TestBed.inject(SettingsStore).setCutOptimizerTrim(5);

        expect(lastSaved(storage)).toMatchObject({ cuttingPlanUpToDate: false });
      });

      it('a Cutting Plan to generate again only when the Job left with an up-to-date one', () => {
        const upToDate = openWith(
          new FakeJobStorage({ ...savedLinearJob, cuttingPlanUpToDate: true }),
        );
        expect(upToDate.cuttingPlanToRestore()).toBe(true);
      });

      it('no Cutting Plan to generate again when the Job left without an up-to-date one', () => {
        const store = openWith(new FakeJobStorage(savedLinearJob));
        expect(store.cuttingPlanToRestore()).toBe(false);
      });

      it('no Cutting Plan to generate again once the Job changes', () => {
        const store = openWith(
          new FakeJobStorage({ ...savedLinearJob, cuttingPlanUpToDate: true }),
        );

        store.setStrategy('fewest-stock');

        expect(store.cuttingPlanToRestore()).toBe(false);
      });

      it('that a restored Job had no Cutting Plan once a new Job starts', () => {
        const storage = new FakeJobStorage({ ...savedLinearJob, cuttingPlanUpToDate: true });
        const store = openWith(storage);

        store.startJob('linear');

        expect(lastSaved(storage)).toMatchObject({ cuttingPlanUpToDate: false });
      });

      it('the lengths with the Unit System they are typed in', () => {
        const storage = new FakeJobStorage();
        const store = openWith(storage);
        store.setStock([{ id: 1, length: '2440', quantity: '' }]);

        TestBed.inject(SettingsStore).setUnitSystem('imperial');

        expect(lastSaved(storage)).toMatchObject({
          unitSystem: 'imperial',
          stock: [{ length: '96 1/16"', quantity: '' }],
        });
      });

      it('the Job apart from the Settings: resetting them leaves it', () => {
        const storage = new FakeJobStorage(savedLinearJob);
        const store = openWith(storage);

        TestBed.inject(SettingsStore).resetAll();
        TestBed.tick();

        // The Unit System goes back to the browser's, so only the lengths may change.
        expect(store.cutList()).toMatchObject([{ id: 1, name: 'leg', quantity: '4' }]);
        expect(store.strategy()).toBe('largest-offcut');
        expect(storage.load()).toMatchObject({
          cuttingType: 'linear',
          cutList: [{ name: 'leg', quantity: '4' }],
          strategy: 'largest-offcut',
        });
        expect(Object.keys(store.jobSettingsEdits())).toEqual(['kerf']);
      });
    });

    it('reads the lengths of a Job saved without a known Unit System in the current one', () => {
      const store = openWith(
        new FakeJobStorage({ ...savedLinearJob, unitSystem: undefined }),
        (settings) => {
          settings.setUnitSystem('imperial');
        },
      );

      expect(store.stock()).toEqual([
        { id: 1, length: '2400', quantity: '' },
        { id: 2, length: 'long', quantity: '' },
      ]);
    });

    it('does not follow a Job saved in another tab', () => {
      localStorage.clear();
      TestBed.configureTestingModule({
        providers: [{ provide: JobStorage, useClass: LocalJobStorage }],
      });
      TestBed.inject(SettingsStore).setUnitSystem('metric');
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);
      TestBed.tick();
      const anotherTab = JSON.stringify({
        ...savedLinearJob,
        stock: [{ length: '900', quantity: '' }],
      });

      localStorage.setItem('virutas.cut-optimizer.job', anotherTab);
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'virutas.cut-optimizer.job',
          newValue: anotherTab,
          storageArea: localStorage,
        }),
      );
      TestBed.tick();

      expect(store.stock()).toEqual([{ id: 1, length: '2400', quantity: '' }]);
      localStorage.clear();
    });

    describe('when browser storage throws', () => {
      class UnreadableJobStorage extends FakeJobStorage {
        override load(): unknown {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        }
      }

      class FullJobStorage extends FakeJobStorage {
        override save(): void {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        }
      }

      it('starts a new Job, and still saves it, when reading throws', () => {
        const storage = new UnreadableJobStorage();
        const store = openWith(storage, (settings) => {
          settings.setCuttingType('sheet');
        });

        store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '' }]);

        expect(store.cuttingType()).toBe('sheet');
        expect(lastSaved(storage)).toMatchObject({
          stock: [{ length: '2440', width: '1220', quantity: '' }],
        });
      });

      it('keeps the Job in memory, without an error, when saving throws', () => {
        const store = openWith(new FullJobStorage(savedLinearJob));

        store.setStock([{ id: 1, length: '1200', quantity: '' }]);
        TestBed.tick();

        expect(store.stock()).toEqual([{ id: 1, length: '1200', quantity: '' }]);
        expect(store.cutList()).toEqual([{ id: 1, name: 'leg', length: '720', quantity: '4' }]);
      });
    });

    describe('opening a Job Link', () => {
      /** The Sheet Job a Job Link holds, read like a saved Job, with every job setting in effect. */
      const sharedSheetJob = {
        unitSystem: 'metric',
        cuttingType: 'sheet',
        stock: [{ length: '2440', width: '1220', quantity: '1' }],
        cutList: [
          { name: 'shelf', length: '800', width: '300', quantity: '4', followsGrain: true },
        ],
        jobSettings: {
          kerf: '3.2',
          trim: '10',
          minimumOffcutLength: '200',
          minimumOffcutWidth: '100',
        },
        strategy: 'largest-offcut',
        cuttingPlanUpToDate: false,
      } as const;

      /** The entries of a Linear Job, to open a Linear Job Link. */
      function linearEntries(): Pick<typeof savedLinearJob, 'stock' | 'cutList' | 'strategy'> {
        const { stock, cutList, strategy } = savedLinearJob;
        return { stock, cutList, strategy };
      }

      it("replaces the Job in progress with the link's Job, Cutting Type and all", () => {
        const store = openWith(new FakeJobStorage(savedLinearJob));

        store.openJob(sharedSheetJob);

        expect({
          cuttingType: store.cuttingType(),
          sheetStock: store.sheetStock(),
          sheetCutList: store.sheetCutList(),
          jobSettingsEdits: store.jobSettingsEdits(),
          sheetStrategy: store.sheetStrategy(),
          stock: store.stock(),
          cutList: store.cutList(),
          strategy: store.strategy(),
          generated: store.generated(),
        }).toEqual({
          cuttingType: 'sheet',
          sheetStock: [{ id: 1, length: '2440', width: '1220', quantity: '1' }],
          sheetCutList: [
            {
              id: 1,
              name: 'shelf',
              length: '800',
              width: '300',
              quantity: '4',
              followsGrain: true,
            },
          ],
          jobSettingsEdits: {
            kerf: '3.2',
            trim: '10',
            minimumOffcutLength: '200',
            minimumOffcutWidth: '100',
          },
          sheetStrategy: 'largest-offcut',
          // The Linear side of the Job in progress goes, as when a new Job starts.
          stock: [{ id: 1, length: '', quantity: '' }],
          cutList: [{ id: 1, name: '', length: '', quantity: '' }],
          strategy: 'fewest-stock',
          generated: undefined,
        });
      });

      it('drops the Cutting Plan of the Job in progress', () => {
        const store = openWith(new FakeJobStorage());
        store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());

        store.openJob({ ...sharedSheetJob, cuttingType: 'linear', ...linearEntries() });

        expect(store.generated()).toBeUndefined();
      });

      it('saves it as the Job in progress', () => {
        const storage = new FakeJobStorage(savedLinearJob);
        const store = openWith(storage);

        store.openJob(sharedSheetJob);

        expect(lastSaved(storage)).toEqual({ version: 1, ...sharedSheetJob });
      });

      it('changes no Setting: not the Cutting Type used last, a Strategy or the Unit System', () => {
        const store = openWith(new FakeJobStorage(), (settings) => {
          settings.setLinearStrategy('largest-offcut');
          settings.setSheetStrategy('simplest-cutting');
        });
        const settings = TestBed.inject(SettingsStore);
        const before = {
          cuttingType: settings.cuttingType(),
          linearStrategy: settings.linearStrategy(),
          sheetStrategy: settings.sheetStrategy(),
          unitSystem: settings.unitSystem(),
          sheetDefaults: settings.sheetCutOptimizerDefaults(),
        };

        store.openJob({ ...sharedSheetJob, strategy: 'fewest-stock', unitSystem: 'imperial' });
        TestBed.tick();

        expect({
          cuttingType: settings.cuttingType(),
          linearStrategy: settings.linearStrategy(),
          sheetStrategy: settings.sheetStrategy(),
          unitSystem: settings.unitSystem(),
          sheetDefaults: settings.sheetCutOptimizerDefaults(),
        }).toEqual(before);
        expect(before).toMatchObject({ cuttingType: 'linear', sheetStrategy: 'simplest-cutting' });
      });

      it('starts on the Strategy chosen last when the link has none it can read', () => {
        const store = openWith(new FakeJobStorage(), (settings) => {
          settings.setSheetStrategy('simplest-cutting');
        });
        const { strategy: _, ...withoutStrategy } = sharedSheetJob;

        store.openJob(withoutStrategy);

        expect(store.sheetStrategy()).toBe('simplest-cutting');
      });

      it('converts the lengths to the current Unit System', () => {
        const store = openWith(new FakeJobStorage(), (settings) => {
          settings.setUnitSystem('imperial');
          settings.setImperialPrecision(16);
        });

        store.openJob(sharedSheetJob);

        expect({
          sheetStock: store.sheetStock(),
          sheetCutList: store.sheetCutList(),
          jobSettingsEdits: store.jobSettingsEdits(),
        }).toEqual({
          // 2440 mm = 96.063", 1220 mm = 48.031", 800 mm = 31.496", 300 mm = 11.811",
          // 3.2 mm = 0.126", 10 mm = 0.394", 200 mm = 7.874" and 100 mm = 3.937", to the
          // nearest 1/16".
          sheetStock: [{ id: 1, length: '96 1/16"', width: '48 1/16"', quantity: '1' }],
          sheetCutList: [
            {
              id: 1,
              name: 'shelf',
              length: '31 1/2"',
              width: '11 13/16"',
              quantity: '4',
              followsGrain: true,
            },
          ],
          jobSettingsEdits: {
            kerf: '1/8"',
            trim: '3/8"',
            minimumOffcutLength: '7 7/8"',
            minimumOffcutWidth: '3 15/16"',
          },
        });
      });

      it('reads the lengths of a link without a known Unit System in the current one', () => {
        const store = openWith(new FakeJobStorage(), (settings) => {
          settings.setUnitSystem('imperial');
        });
        const { unitSystem: _, ...withoutUnitSystem } = sharedSheetJob;

        store.openJob(withoutUnitSystem);

        expect(store.sheetStock()).toEqual([
          { id: 1, length: '2440', width: '1220', quantity: '1' },
        ]);
      });

      it('has a Cutting Plan to generate again when the shared Job had an up-to-date one', () => {
        const store = openWith(new FakeJobStorage());

        store.openJob({ ...sharedSheetJob, cuttingPlanUpToDate: true });

        expect(store.cuttingPlanToRestore()).toBe(true);
      });

      it('has no Cutting Plan to generate again when the shared Job had none', () => {
        const store = openWith(
          new FakeJobStorage({ ...savedLinearJob, cuttingPlanUpToDate: true }),
        );

        store.openJob(sharedSheetJob);

        expect(store.cuttingPlanToRestore()).toBe(false);
      });

      it('opens a Linear Job, the Sheet side starting empty', () => {
        const store = openWith(new FakeJobStorage(savedSheetJob));

        store.openJob({
          ...sharedSheetJob,
          cuttingType: 'linear',
          ...linearEntries(),
          jobSettings: { kerf: '2.5', trim: '0', minimumOffcutLength: '300' },
        });

        expect({
          cuttingType: store.cuttingType(),
          stock: store.stock(),
          cutList: store.cutList(),
          strategy: store.strategy(),
          jobSettingsEdits: store.jobSettingsEdits(),
          sheetStock: store.sheetStock(),
          sheetCutList: store.sheetCutList(),
        }).toEqual({
          cuttingType: 'linear',
          stock: [
            { id: 1, length: '2400', quantity: '' },
            { id: 2, length: 'long', quantity: '' },
          ],
          cutList: [{ id: 1, name: 'leg', length: '720', quantity: '4' }],
          strategy: 'largest-offcut',
          jobSettingsEdits: { kerf: '2.5', trim: '0', minimumOffcutLength: '300' },
          sheetStock: [{ id: 1, length: '', width: '', quantity: '' }],
          sheetCutList: [
            { id: 1, name: '', length: '', width: '', quantity: '', followsGrain: false },
          ],
        });
      });
    });
  });
});
