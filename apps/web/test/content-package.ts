import type { LaunchResponse, PackagePage } from '@open-lms/contracts';
import { CONTENT_ORIGIN, EXPIRES, launchAnswer } from './learning';

/** A launch of a content package, with the lines of its menu. */
export function contentAnswer(menu: readonly PackagePage[]): LaunchResponse {
  const playerUrl = `${CONTENT_ORIGIN}/s/launch/f/`;
  return launchAnswer({
    content: { kind: 'scorm', untracked: true },
    scorm: {
      scormVersion: 'ims',
      playerUrl,
      mayRecord: false,
      menu: [...menu],
      expiresAt: EXPIRES,
    },
  });
}
