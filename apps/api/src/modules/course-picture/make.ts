import { MadePictureProblem, type MadePicture } from '@open-lms/contracts';
import {
  CompanyLimitError,
  failMadePicture,
  findAiKey,
  findCoursePreview,
  findMadePicture,
  orderCoursePicture,
  saveMadePicture,
  type AuditActor,
  type Database,
  type OrderResult,
  type PictureOrder,
} from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { AiProviderError, type AiProblem } from '../ai-provider/call.js';
import { ownerOf } from '../ai-provider/settings.js';
import { drawnAnew } from './encode.js';
import { openAiPicture, PICTURE_TIMEOUT_MS } from './openai.js';
import { picturePrompt } from './prompt.js';
import { type PictureMaker } from './settings.js';

// Longer than the wait for the provider, so an answer that came in time is still kept.
const GIVE_UP_AFTER_MS = PICTURE_TIMEOUT_MS + 60_000;

const PROBLEMS: Readonly<Record<AiProblem, MadePictureProblem>> = {
  key_refused: 'key_refused',
  no_model_access: 'no_model_access',
  limit_reached: 'limit_reached',
  not_accepted: 'not_accepted',
  unreachable: 'unreachable',
  no_answer: 'failed',
  not_set_up: 'not_set_up',
  key_unreadable: 'not_set_up',
};

export interface MakingDeps {
  db: Database;
  maker: PictureMaker;
  log: Log;
}

/** The company's own OpenAI key, whichever provider writes its texts. Undefined without one. */
async function openKey(
  { db, maker: { ai, perDay } }: Pick<MakingDeps, 'db' | 'maker'>,
  organisationId: string,
): Promise<string | undefined> {
  if (perDay === 0) {
    return undefined;
  }
  const { status, box } = ai;
  const saved =
    status === 'ready' && box ? await findAiKey(db, organisationId, 'openai') : undefined;
  return saved && box?.open(saved, ownerOf(saved));
}

export const canMakePictures = async (
  deps: Pick<MakingDeps, 'db' | 'maker'>,
  organisationId: string,
): Promise<boolean> => (await openKey(deps, organisationId)) !== undefined;

function problemOf(err: unknown): MadePictureProblem {
  if (err instanceof AiProviderError) {
    return PROBLEMS[err.reason];
  }
  return err instanceof CompanyLimitError ? 'no_room' : 'failed';
}

// An `AiProviderError` has none of the provider's own words, which can repeat part of the key.
async function failed({ db, log }: MakingDeps, order: PictureOrder, err: unknown): Promise<void> {
  const problem = problemOf(err);
  const status = err instanceof AiProviderError ? err.status : undefined;
  const why = problem === 'failed' ? { error: reasonOf(err) } : {};
  const courseId = order.course.id;
  log({ level: 'warn', msg: 'course picture not made', courseId, problem, status, ...why });
  await failMadePicture(db, order.id, problem);
}

/** Makes the picture that was ordered: one request, and no second one whatever comes of it. */
async function make(
  deps: MakingDeps,
  actor: AuditActor,
  { key, order }: { key: string; order: PictureOrder },
): Promise<void> {
  const { db, maker, log } = deps;
  try {
    const prompt = picturePrompt(order.course, order.mainColor);
    const picture = await drawnAnew(await openAiPicture(maker, key, prompt));
    const result = await saveMadePicture(db, actor, order, picture);
    const byteSize = picture.bytes.length;
    log({ level: 'info', msg: `course picture ${result}`, courseId: order.course.id, byteSize });
  } catch (err) {
    await failed(deps, order, err).catch((lost: unknown) =>
      log({ level: 'error', msg: 'course picture left open', error: reasonOf(lost) }),
    );
  }
}

type Ordered = OrderResult['status'] | 'not_set_up';

/**
 * Orders a picture and makes it after the answer: nobody waits for it. Nothing is noted or sent for a
 * company without a key.
 */
export async function startPicture(
  deps: MakingDeps,
  actor: AuditActor,
  asked: { courseId: string; automatic: boolean },
): Promise<Ordered | { orderId: string }> {
  const key = await openKey(deps, actor.organisationId);
  if (key === undefined) {
    return 'not_set_up';
  }
  const { perDay } = deps.maker;
  const limits = { perDay, giveUpAfterMs: GIVE_UP_AFTER_MS };
  const result = await orderCoursePicture(deps.db, actor, asked, limits);
  if (result.status === 'ordered') {
    void make(deps, actor, { key, order: result.order });
    if (!asked.automatic) {
      return { orderId: result.order.id };
    }
  }
  return result.status;
}

/** What is said of a course's made picture now. */
export async function pictureState(
  deps: Pick<MakingDeps, 'db' | 'maker'>,
  actor: AuditActor,
  courseId: string,
  orderId?: string,
): Promise<MadePicture> {
  const { organisationId } = actor;
  const [available, last] = await Promise.all([
    canMakePictures(deps, organisationId),
    findMadePicture(deps.db, organisationId, courseId, orderId),
  ]);
  // A server that is older than the row may not know its problem.
  const problem = MadePictureProblem.catch('failed')
    .nullable()
    .parse(last?.problem ?? null);
  if (orderId && last?.state === 'made') {
    const bytes = await findCoursePreview(deps.db, actor, courseId, orderId);
    if (!bytes) {
      return { available, state: 'none', problem: null };
    }
    return {
      available,
      state: 'made',
      problem: null,
      preview: { contentType: 'image/webp', data: bytes.toString('base64') },
    };
  }
  return { available, state: last?.state ?? 'none', problem };
}
