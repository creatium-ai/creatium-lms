/** The caller saw a draft, and learners would get the change at once by now. Nothing was saved. */
export interface PublishedMeanwhile {
  status: 'published_meanwhile';
}

/** Thrown inside the transaction, so that nothing of the change stays. */
export class WentLive extends Error {}

export function refusedAsLive(fault: unknown): PublishedMeanwhile {
  if (fault instanceof WentLive) {
    return { status: 'published_meanwhile' };
  }
  throw fault;
}
