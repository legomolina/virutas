import { DOCUMENT, inject, Service } from '@angular/core';
import type { JobDocument } from './job-document.calc';
import type { JobStorage } from './job-storage';

/** The `localStorage` key the Cut Optimizer's Job is saved under, beside the Settings. */
const KEY = 'virutas.cut-optimizer.job';

/**
 * The Cut Optimizer's Job saved in the browser's `localStorage`, best effort: when the browser
 * blocks storage or it is full, nothing loads and saving does nothing, so the Job stays in memory.
 */
@Service()
export class LocalJobStorage implements JobStorage {
  private readonly window = inject(DOCUMENT).defaultView;

  load(): unknown {
    try {
      const text = this.window?.localStorage.getItem(KEY) ?? null;
      return text === null ? undefined : (JSON.parse(text) as unknown);
    } catch {
      // Blocked, or not JSON: there is no Job to read.
      return undefined;
    }
  }

  save(document: JobDocument): void {
    try {
      this.window?.localStorage.setItem(KEY, JSON.stringify(document));
    } catch {
      // Blocked, private mode or full: the Job stays in memory.
    }
  }
}
