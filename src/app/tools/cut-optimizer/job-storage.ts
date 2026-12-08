import { inject, Service } from '@angular/core';
import type { JobDocument } from './job-document.calc';
import { LocalJobStorage } from './local-job-storage';

/**
 * Where the Cut Optimizer keeps its Job between visits (ADR 0010), apart from the Settings.
 * Synchronous, so the Cut Optimizer opens on the saved Job at once. Browser storage by default.
 * A Job saved in another tab is not followed: each tab reads it only when the Cut Optimizer opens.
 */
@Service({ factory: () => inject(LocalJobStorage) })
export abstract class JobStorage {
  /** What was saved, unchecked: anything, or `undefined` when nothing was. */
  abstract load(): unknown;

  abstract save(document: JobDocument): void;
}
