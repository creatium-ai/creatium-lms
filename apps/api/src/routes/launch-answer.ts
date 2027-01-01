import { type ItemLaunchResponse, PageDoc } from '@open-lms/contracts';
import {
  filesOfItem,
  findPage,
  lessonFilesById,
  lessonFilesIn,
  pollStateOf,
  REPORT_EVERY_SECONDS,
  videoFiles,
  type Database,
  type LaunchResult,
  type PlaybackRequest,
} from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { playbackFor } from '../videos/playback.js';
import { forLearner } from './collection-values.js';
import { toAttemptProgress, toContent } from './course-shapes.js';

type Launched = Extract<LaunchResult, { status: 'launched' }>;
type Owner = { organisationId: string; userId: string };

/** What is written in a page: only a launch says it. */
async function writtenIn(db: Database, { organisationId }: Owner, pageId: string | null) {
  const page = pageId === null ? undefined : await findPage(db, organisationId, pageId);
  return page ? { page: PageDoc.parse(page.doc) } : {};
}

/** What the person answered in a poll before, and the results if they may see them. */
async function answeredIn(db: Database, { attempt, item }: Launched) {
  return item?.poll ? { poll: await pollStateOf(db, item, item.poll, attempt.id) } : {};
}

/** The PDFs, Word files and slide decks that an item is. */
const filesOf = async (db: Database, { organisationId }: Owner, item: Launched['item']) =>
  item ? lessonFilesIn(await lessonFilesById(db, organisationId, filesOfItem(item)), item) : [];

/** Undefined when the file was replaced since the launch: the answer is about the one from before. */
async function playbackOf(
  db: Database,
  request: PlaybackRequest,
  videoId: string | null,
  log: Log,
) {
  if (videoId === null) {
    return null;
  }
  const playback = await playbackFor(db, request, log);
  return playback.videoId === videoId ? playback : undefined;
}

/** What a player needs, less what only a package has. Undefined when the course changed since the launch. */
export async function launchAnswer(
  db: Database,
  owner: Owner,
  launched: Launched,
  log: Log,
): Promise<Omit<ItemLaunchResponse, 'scorm' | 'cmi5' | 'lti'> | undefined> {
  const { attempt, course, item, launchId } = launched;
  const opened = item ?? course;
  const { videoId } = opened;
  const files = videoId ? await videoFiles(db, owner.organisationId, [videoId]) : undefined;
  const lessonFiles = await filesOf(db, owner, item);
  const content = forLearner(
    toContent({ ...course, ...item }, files?.get(videoId ?? ''), lessonFiles),
  );
  if (!content) {
    return undefined;
  }
  const request = { ...owner, attemptId: attempt.id, launchId };
  const playback = await playbackOf(db, request, videoId, log);
  if (playback === undefined) {
    return undefined;
  }
  return {
    attempt: toAttemptProgress(attempt),
    course: { id: course.id, title: course.title },
    item: { id: opened.id, title: opened.title },
    content,
    resumePositionSeconds: attempt.positionSeconds,
    reportEverySeconds: REPORT_EVERY_SECONDS,
    ...(content.kind === 'video' && { supportsReportSequence: true as const }),
    launchId,
    ...(await writtenIn(db, owner, item?.pageId ?? null)),
    ...(await answeredIn(db, launched)),
    playback,
  };
}
