import type { ApiFailure } from './admin-call';

/**
 * Whether a change that failed may have been made all the same: no answer came, or a yes this build
 * cannot read. Never after a no, nor when the API could not check who was asking and did nothing.
 */
export const mayBeDone = (failure: ApiFailure): boolean =>
  failure.kind === 'unreadable' || (failure.kind === 'unavailable' && failure.reason === 'network');
