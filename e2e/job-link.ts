import { deflateRawSync } from 'node:zlib';

/**
 * A Sheet Job document of version 1, in millimetres, with every job setting written, as a Job
 * Link holds it: four 800 × 300 mm shelves from one 2440 × 1220 mm sheet, with an up-to-date
 * Cutting Plan when it was shared.
 */
export const SHARED_SHEET_JOB = {
  version: 1,
  unitSystem: 'metric',
  cuttingType: 'sheet',
  stock: [{ length: '2440 mm', width: '1220 mm', quantity: '1' }],
  cutList: [
    { name: 'shelf', length: '800 mm', width: '300 mm', quantity: '4', followsGrain: true },
  ],
  jobSettings: {
    kerf: '4 mm',
    trim: '10 mm',
    minimumOffcutLength: '300 mm',
    minimumOffcutWidth: '300 mm',
  },
  strategy: 'fewest-stock',
  cuttingPlanUpToDate: true,
} as const;

/**
 * The address of the Job Link holding `document`, built here the way ADR 0011 describes the format
 * (JSON, compressed with `deflate-raw`, in base64url), not with the app's own code.
 */
export function jobLinkTo(document: object = SHARED_SHEET_JOB): string {
  const data = deflateRawSync(JSON.stringify(document)).toString('base64url');
  return `/cut-optimizer?job=${data}`;
}
