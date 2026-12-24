import { type LaunchKey } from './launch-keys.js';

export const RESULT_PATH = '/launch-results/:attemptId/:launchId';

export interface LaunchIds {
  attemptId: string;
  launchId: string;
}

/**
 * Where the server of a coach, roleplay or assessment sends its signed result: the `resultUrl` of
 * the packet, and the only audience of that result, so it counts for this one launch.
 */
export const resultUrlOf = (key: LaunchKey, { attemptId, launchId }: LaunchIds): string =>
  `${key.issuer}/launch-results/${attemptId}/${launchId}`;
