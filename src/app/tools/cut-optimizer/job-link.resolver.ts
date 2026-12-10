import type { Data, ResolveFn } from '@angular/router';
import type { SavedJob } from './job-document.calc';
import { readJobLink } from './job-link.calc';

/** The query parameter of the Cut Optimizer's address that holds a Job Link's Job (ADR 0011). */
export const JOB_LINK_PARAMETER = 'job';

/** A Job Link in the Cut Optimizer's address, and the Job it holds, if it can be read. */
export class JobLinkInAddress {
  /** The Job of the link, or `undefined` when the link is unreadable (ADR 0011). */
  readonly job: SavedJob | undefined;

  constructor(job: SavedJob | undefined) {
    this.job = job;
  }
}

/** The key of the route data the resolved Job Link is under. */
const JOB_LINK_DATA = 'jobLink';

/**
 * Reads the Job Link in the address before the Cut Optimizer opens: inflating it is asynchronous,
 * and the page reads its Job synchronously (ADR 0011). Gives `null` when there is no Job Link.
 */
const jobLinkResolver: ResolveFn<JobLinkInAddress | null> = async (route) => {
  const data = route.queryParamMap.get(JOB_LINK_PARAMETER);
  return data === null ? null : new JobLinkInAddress(await readJobLink(data));
};

/** The route's resolvers that read the Job Link in the address. */
export const resolveJobLink = { [JOB_LINK_DATA]: jobLinkResolver };

/** The Job Link the route's `data` holds, if the address had one. */
export function jobLinkIn(data: Data): JobLinkInAddress | undefined {
  const resolved: unknown = data[JOB_LINK_DATA];
  return resolved instanceof JobLinkInAddress ? resolved : undefined;
}
