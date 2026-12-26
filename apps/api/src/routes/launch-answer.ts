import { type ItemLaunchResponse, PageDoc } from '@open-lms/contracts';
import {
  findPage,
  lessonFilesById,
  REPORT_EVERY_SECONDS,
  videoFiles,
  type Database,
  type LaunchResult,
} from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { playbackFor } from '../videos/playback.js';
import { toAttemptProgress, toContent } from './course-shapes.js';

type Launched = Extract<LaunchResult, { status: 'launched' }>;
type Owner = { organisationId: string; userId: string };

/** What is written in a page: only a launch says it. */
async function writtenIn(db: Database, { organisationId }: Owner, pageId: string | null) {
  const page = pageId === null ? undefined : await findPage(db, organisationId, pageId);
  return page ? { page: PageDoc.parse(page.doc) } : {};
}

/** The PDF, Word file or slide deck that an item is. */
async function fileOf(db: Database, { organisationId }: Owner, item: Launched['item']) {
  const fileId = item?.fileId;
  return fileId ? (await lessonFilesById(db, organisationId, [fileId])).get(fileId) : undefined;
}

/** What a player needs, less what only a package has. Undefined when the course changed since the launch. */
export async function launchAnswer(
  db: Database,
  owner: Owner,
  { attempt, course, item, launchId }: Launched,
  log: Log,
): Promise<Omit<ItemLaunchResponse, 'scorm' | 'cmi5' | 'lti'> | undefined> {
  const { videoId } = item ?? course;
  const files = videoId ? await videoFiles(db, owner.organisationId, [videoId]) : undefined;
  const lessonFile = await fileOf(db, owner, item);
  const content = toContent({ ...course, ...item }, files?.get(videoId ?? ''), lessonFile);
  if (!content) {
    return undefined;
  }
  const opened = item ?? course;
  const request = { ...owner, attemptId: attempt.id, launchId };
  return {
    attempt: toAttemptProgress(attempt),
    course: { id: course.id, title: course.title },
    item: { id: opened.id, title: opened.title },
    content,
    resumePositionSeconds: attempt.positionSeconds,
    reportEverySeconds: REPORT_EVERY_SECONDS,
    launchId,
    ...(await writtenIn(db, owner, item?.pageId ?? null)),
    playback: videoId ? await playbackFor(db, request, log) : null,
  };
}
