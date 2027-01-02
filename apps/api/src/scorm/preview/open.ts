import { randomUUID } from 'node:crypto';
import { type ScormLaunch } from '@open-lms/contracts';
import {
  pagesInTab,
  previewScormPackage,
  type Transaction,
  type VideoToPreview,
} from '@open-lms/db';
import { originFor } from '../content/settings.js';
import { type ScormContent } from '../launch.js';
import { openingOf } from '../opening.js';
import { PREVIEW_SECONDS, sealPass } from './pass.js';
import { readyFor } from './ready.js';

/**
 * Where the package of a SCORM lesson plays in the preview, as a launch would say it. Nothing is
 * stored for it. Undefined when the lesson has no package.
 */
export async function openScormPreview(
  tx: Transaction,
  scorm: ScormContent | undefined,
  { userId, ...lesson }: VideoToPreview & { userId: string },
): Promise<ScormLaunch | undefined> {
  const { box, settings } = readyFor(scorm, 'SCORM');
  const played = await previewScormPackage(tx, lesson);
  if (!played) {
    return undefined;
  }
  const now = Date.now();
  const seen = { ...lesson, userId, packageId: played.id, launchId: randomUUID() };
  const pass = sealPass(box, 'scorm', seen, now);
  return openingOf({
    package: played,
    at: `${originFor(settings, played.id)}/p/${pass}/`,
    expiresAt: new Date(now + PREVIEW_SECONDS * 1000),
    isInTab: await pagesInTab(tx, played),
  });
}
