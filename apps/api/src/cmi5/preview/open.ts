import { randomUUID } from 'node:crypto';
import { type Cmi5Launch } from '@open-lms/contracts';
import { previewCmi5Package, type Transaction, type VideoToPreview } from '@open-lms/db';
import { cmi5 } from '@open-lms/standards';
import { originFor } from '../../scorm/content/settings.js';
import { type ScormContent } from '../../scorm/launch.js';
import { type PassUse, PREVIEW_SECONDS, sealPass } from '../../scorm/preview/pass.js';
import { readyFor } from '../../scorm/preview/ready.js';
import { seenIn } from './seen.js';

/**
 * Where the package of a cmi5 lesson plays in the preview, as a launch would say it. Nothing is
 * stored for it. Undefined when the lesson has no package.
 */
export async function openCmi5Preview(
  tx: Transaction,
  content: ScormContent | undefined,
  { userId, ...lesson }: VideoToPreview & { userId: string },
): Promise<Cmi5Launch | undefined> {
  const { box, settings } = readyFor(content, 'cmi5');
  const played = await previewCmi5Package(tx, lesson);
  if (!played) {
    return undefined;
  }
  const now = Date.now();
  const pass = { ...lesson, userId, packageId: played.id, launchId: randomUUID() };
  const { au, data } = seenIn(pass, played, settings);
  const at = (use: PassUse) =>
    `${originFor(settings, played.id)}/p/${sealPass(box, use, pass, now)}`;
  const { location } = au;
  const auUrl =
    location.kind === 'package'
      ? new URL(`${at('cmi5-files')}/cmi5/${location.href}`).href
      : location.url;
  const records = at('cmi5-records');
  const { agent: actor, registration, activityId } = data;
  return {
    launchUrl: cmi5.buildCmi5LaunchUrl({
      ...{ auUrl, endpoint: `${records}/xapi/`, fetch: `${records}/fetch` },
      ...{ actor, registration, activityId },
    }),
    launchMethod: au.launchMethod,
    expiresAt: new Date(now + PREVIEW_SECONDS * 1000).toISOString(),
  };
}
