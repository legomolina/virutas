import { InjectionToken } from '@angular/core';
import type { CutOptimizerInput, CuttingPlan } from './cut-optimizer.calc';
import type { SheetCutOptimizerInput, SheetCuttingPlan } from './sheet-cutting.calc';

/** What the worker is asked to plan: the input of one Cutting Type's engine. */
export type CuttingPlanJob =
  | { readonly cuttingType: 'linear'; readonly input: CutOptimizerInput }
  | { readonly cuttingType: 'sheet'; readonly input: SheetCutOptimizerInput };

/** Builds a Cutting Plan without blocking the page. */
export type CuttingPlanner = (input: CutOptimizerInput) => Promise<CuttingPlan>;

/** Builds a Sheet Cutting Plan without blocking the page. */
export type SheetCuttingPlanner = (input: SheetCutOptimizerInput) => Promise<SheetCuttingPlan>;

/**
 * Builds the Cutting Plan in a Web Worker, so the page stays responsive while the engine runs.
 * Each plan gets a worker of its own, closed once the plan arrives.
 */
async function planInWorker<Plan>(job: CuttingPlanJob): Promise<Plan> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./cut-optimizer.worker', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener('message', (event: MessageEvent<Plan>) => {
      worker.terminate();
      resolve(event.data);
    });
    worker.addEventListener('error', (event) => {
      worker.terminate();
      reject(new Error(`The Cutting Plan could not be built: ${event.message}`));
    });
    worker.addEventListener('messageerror', () => {
      worker.terminate();
      reject(new Error('The Cutting Plan could not be read from the worker.'));
    });
    worker.postMessage(job);
  });
}

/** Builds a Linear Cutting Plan in a Web Worker. */
export const planCutsInWorker: CuttingPlanner = async (input) =>
  planInWorker({ cuttingType: 'linear', input });

/** Builds a Sheet Cutting Plan in a Web Worker. */
export const planSheetCutsInWorker: SheetCuttingPlanner = async (input) =>
  planInWorker({ cuttingType: 'sheet', input });

/** How the Cut Optimizer page builds the Cutting Plan: in a Web Worker unless replaced. */
export const CUTTING_PLANNER = new InjectionToken<CuttingPlanner>('CUTTING_PLANNER', {
  providedIn: 'root',
  factory: (): CuttingPlanner => planCutsInWorker,
});

/** How the Cut Optimizer page builds a Sheet Cutting Plan: in a Web Worker unless replaced. */
export const SHEET_CUTTING_PLANNER = new InjectionToken<SheetCuttingPlanner>(
  'SHEET_CUTTING_PLANNER',
  { providedIn: 'root', factory: (): SheetCuttingPlanner => planSheetCutsInWorker },
);
