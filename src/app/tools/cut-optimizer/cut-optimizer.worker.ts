/// <reference lib="webworker" />
// Runs the Cut Optimizer engines off the page's main thread. It only passes messages:
// every rule of the Cutting Plan lives in `planCuts` (Linear) and `planSheetCuts` (Sheet).
import { planCuts } from './cut-optimizer.calc';
import type { CuttingPlanJob } from './cutting-planner';
import { planSheetCuts } from './sheet-cutting.calc';

addEventListener('message', (event: MessageEvent<CuttingPlanJob>) => {
  const job = event.data;
  postMessage(job.cuttingType === 'sheet' ? planSheetCuts(job.input) : planCuts(job.input));
});
