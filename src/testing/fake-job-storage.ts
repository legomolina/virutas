import type { Provider } from '@angular/core';
import type { JobDocument } from '../app/tools/cut-optimizer/job-document.calc';
import { JobStorage } from '../app/tools/cut-optimizer/job-storage';

/**
 * An in-memory stand-in for the browser storage the Cut Optimizer's Job is saved to, so specs
 * start from the Job they choose and leave nothing behind for the next one.
 */
export class FakeJobStorage extends JobStorage {
  private saved: unknown;

  /** Every document saved, oldest first. */
  readonly saves: JobDocument[] = [];

  /** @param saved What a previous visit left saved, unchecked. */
  constructor(saved?: unknown) {
    super();
    this.saved = saved;
  }

  /** The last document saved, or `undefined` when nothing was saved. */
  get lastSaved(): JobDocument | undefined {
    return this.saves.at(-1);
  }

  load(): unknown {
    return this.saved;
  }

  save(document: JobDocument): void {
    this.saved = document;
    this.saves.push(document);
  }
}

/** Provides `storage` (an empty one unless given) as the storage the Job is saved to. */
export function provideFakeJobStorage(storage: JobStorage = new FakeJobStorage()): Provider {
  return { provide: JobStorage, useValue: storage };
}
