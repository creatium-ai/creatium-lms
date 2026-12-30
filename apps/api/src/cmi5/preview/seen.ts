import { type PlayedCmi5Package } from '@open-lms/db';
import { type ContentSettings } from '../../scorm/content/settings.js';
import { type PreviewPass } from '../../scorm/preview/pass.js';
import { firstLaunch } from '../launch.js';

export type Seen = ReturnType<typeof firstLaunch>;

/** What the content of a preview is told: always that of a first launch, as nothing was kept. */
export const seenIn = (
  { userId, launchId }: PreviewPass,
  played: PlayedCmi5Package,
  { webOrigin }: ContentSettings,
): Seen =>
  // One made-up id is enough: no other launch belongs to this registration.
  firstLaunch({
    ...{ package: played, userId, webOrigin, launchId },
    ...{ registration: launchId, now: Date.now() },
  });
