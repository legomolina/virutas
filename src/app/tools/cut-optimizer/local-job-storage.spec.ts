import { TestBed } from '@angular/core/testing';
import type { JobDocument } from './job-document.calc';
import { JobStorage } from './job-storage';
import { LocalJobStorage } from './local-job-storage';

const KEY = 'virutas.cut-optimizer.job';

const job: JobDocument = {
  version: 1,
  unitSystem: 'metric',
  cuttingType: 'linear',
  stock: [{ length: '2400', quantity: '' }],
  cutList: [{ name: 'leg', length: '720', quantity: '2' }],
  jobSettings: { kerf: '2.5 mm' },
  strategy: 'fewest-stock',
  cuttingPlanUpToDate: false,
};

function blocked(): never {
  throw new DOMException('The operation is insecure.', 'SecurityError');
}

describe('LocalJobStorage', () => {
  let storage: JobStorage;

  beforeEach(() => {
    localStorage.clear();
    storage = TestBed.inject(JobStorage);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('is the storage the Job is saved to', () => {
    expect(storage).toBeInstanceOf(LocalJobStorage);
  });

  it('loads nothing when nothing was saved', () => {
    expect(storage.load()).toBeUndefined();
  });

  it('loads back what it saved', () => {
    storage.save(job);

    expect(storage.load()).toEqual(job);
  });

  it('saves under a key of its own, as JSON, leaving the Settings alone', () => {
    localStorage.setItem('virutas.settings', '{"version":2,"unitSystem":"imperial"}');

    storage.save(job);

    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toEqual(job);
    expect(localStorage.getItem('virutas.settings')).toBe('{"version":2,"unitSystem":"imperial"}');
  });

  it('loads nothing from corrupted data', () => {
    localStorage.setItem(KEY, '{"version":1,');

    expect(storage.load()).toBeUndefined();
  });

  it('loads nothing when the browser blocks reading', () => {
    localStorage.setItem(KEY, '{"version":1}');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);

    expect(storage.load()).toBeUndefined();
  });

  it('carries on when the browser refuses to save', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);

    expect(() => {
      storage.save(job);
    }).not.toThrow();
    expect(localStorage).toHaveLength(0);
  });
});
