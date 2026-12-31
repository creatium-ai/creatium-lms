import { type SecretBox } from '../../modules/secrets/secret-box.js';
import { ApiError } from '../../errors.js';
import { type ScormContent } from '../launch.js';
import { contentOff } from '../off.js';

/** What packages need to play in the preview, or the refusal that says what this server lacks. */
export function readyFor(
  content: ScormContent | undefined,
  label: string,
): ScormContent & { box: SecretBox } {
  if (!content) {
    throw contentOff(label);
  }
  const { box } = content;
  if (!box) {
    throw new ApiError(
      'launch_unavailable',
      'Packages can’t be played in the preview until this LMS has an encryption key',
    );
  }
  return { ...content, box };
}
