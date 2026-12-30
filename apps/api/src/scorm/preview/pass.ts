import { z } from 'zod';
import { type SecretBox, type SecretOwner } from '../../modules/secrets/secret-box.js';

/** How long a package that was opened in the preview goes on. */
export const PREVIEW_SECONDS = 2 * 60 * 60;

/**
 * What a pass is good for. One for something else does not open: a cmi5 package on a site of its own
 * is told where its records go, and not where files are.
 */
export type PassUse = 'scorm' | 'cmi5-files' | 'cmi5-records';

/** Who looks at which package of which lesson. */
export interface PreviewPass {
  organisationId: string;
  userId: string;
  courseId: string;
  itemId: string;
  packageId: string;
  /** Made up when the lesson was opened. No launch has it. */
  launchId: string;
}

const Sealed = z.object({
  userId: z.guid(),
  courseId: z.guid(),
  itemId: z.guid(),
  packageId: z.guid(),
  launchId: z.guid(),
  endsAt: z.int(),
});

const PASS = /^([0-9a-f-]{36})\.([0-9a-f]{16})\.([\w-]{1,1000})$/;

/** The install's key ties a pass to the preview, so nothing else it seals is taken for one. */
const ownerOf = (organisationId: string, use: PassUse): SecretOwner => ({
  organisationId,
  provider: use,
  secretFor: 'course-preview',
});

/**
 * The secret in the address of a package in the preview. Nothing of it is stored: it says all by
 * itself. The company is in front, as the seal is tied to it, and the rest cannot be read.
 */
export function sealPass(
  box: SecretBox,
  use: PassUse,
  { organisationId, ...seen }: PreviewPass,
  now: number,
): string {
  const text = JSON.stringify({ ...seen, endsAt: now + PREVIEW_SECONDS * 1000 });
  const { sealedKey, sealedWith } = box.seal(text, ownerOf(organisationId, use));
  return [organisationId, sealedWith, sealedKey].join('.');
}

/** Sealed by this install does not say that it fits: another version of it may have sealed it. */
function readSealed(text: string): z.infer<typeof Sealed> | undefined {
  try {
    return Sealed.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

/** What a pass says, or undefined for anything that is none, is for another use, or is over. */
export function openPass(
  box: SecretBox,
  use: PassUse,
  sent: unknown,
  now: number,
): PreviewPass | undefined {
  const [, organisationId, sealedWith, sealedKey] =
    (typeof sent === 'string' && PASS.exec(sent)) || [];
  if (organisationId === undefined) {
    return undefined;
  }
  const text = box.open({ sealedKey, sealedWith }, ownerOf(organisationId, use));
  const sealed = text === undefined ? undefined : readSealed(text);
  if (!sealed) {
    return undefined;
  }
  const { endsAt, ...seen } = sealed;
  return now < endsAt ? { organisationId, ...seen } : undefined;
}
