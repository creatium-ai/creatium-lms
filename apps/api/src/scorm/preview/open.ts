import { type ScormLaunch } from '@open-lms/contracts';
import { previewScormPackage, type Transaction, type VideoToPreview } from '@open-lms/db';
import { ApiError } from '../../errors.js';
import { originFor } from '../content/settings.js';
import { type ScormContent } from '../launch.js';
import { contentOff } from '../off.js';
import { PREVIEW_SECONDS, sealPass } from './pass.js';

const noKey = () =>
  new ApiError(
    'launch_unavailable',
    'Packages can’t be played in the preview until this LMS has an encryption key',
  );

/**
 * Where the package of a SCORM lesson plays in the preview, as a launch would say it. Nothing is
 * stored for it. Undefined when the lesson has no package.
 */
export async function openScormPreview(
  tx: Transaction,
  scorm: ScormContent | undefined,
  { userId, ...lesson }: VideoToPreview & { userId: string },
): Promise<ScormLaunch | undefined> {
  if (!scorm) {
    throw contentOff('SCORM');
  }
  const { box, settings } = scorm;
  if (!box) {
    throw noKey();
  }
  const played = await previewScormPackage(tx, lesson);
  if (!played) {
    return undefined;
  }
  const now = Date.now();
  const pass = sealPass(box, 'scorm', { ...lesson, userId, packageId: played.id }, now);
  return {
    scormVersion: played.scormVersion,
    playerUrl: `${originFor(settings, played.id)}/p/${pass}/`,
    mayRecord: played.mayRecord,
    expiresAt: new Date(now + PREVIEW_SECONDS * 1000).toISOString(),
  };
}
