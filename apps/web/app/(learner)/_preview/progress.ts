import {
  type AttemptProgress,
  type ItemLaunchResponse,
  joinStretches,
  type ProgressReportBody,
  secondsIn,
  type Stretch,
} from '@open-lms/contracts';
import type { MyItem, MyOutline } from '../../_api/my-outline';
import { doneIn, itemsOf, opensAfterIn } from '../_course/outline-model';

/** As the server counts it: the length is in whole seconds, and the video may end just before. */
const GRACE_SECONDS = 1;
const FULL = 100;

interface Watched {
  /** The uploaded file, or the address of a video elsewhere. */
  source: string | null;
  /** Null while the author has not said how long the video is: nothing can be counted then. */
  lengthSeconds: number | null;
  percent: number;
  seen: Stretch[];
}

interface Kept {
  attempt: AttemptProgress;
  positionSeconds: number;
  video: Watched | null;
}

function videoOf({ content, playback }: ItemLaunchResponse): Watched | null {
  if (content.kind !== 'video') {
    return null;
  }
  const { url, durationSeconds: lengthSeconds, completionPercent: percent } = content;
  return { source: playback?.videoId ?? url, lengthSeconds, percent, seen: [] };
}

/** Where a lesson goes on. Another video in it starts from its beginning: nothing of it was seen. */
function goingOn(held: Kept | undefined, answer: ItemLaunchResponse): Omit<Kept, 'attempt'> {
  const video = videoOf(answer);
  if (!held || (video && video.source !== held.video?.source)) {
    return { positionSeconds: 0, video };
  }
  const { positionSeconds, video: before } = held;
  return { positionSeconds, video: video && { ...video, seen: before?.seen ?? [] } };
}

/** A late word on a file that was replaced counts for nothing, as on the server. */
const isOfAnother = ({ videoId }: ProgressReportBody, { video }: Kept): boolean =>
  videoId !== undefined && videoId !== video?.source;

const now = (): string => new Date().toISOString();

const begun = (itemId: string): AttemptProgress => ({
  attemptId: itemId,
  progress: 0,
  timeSpentSeconds: 0,
  startedAt: now(),
  lastActivityAt: now(),
  completedAt: null,
});

const finished = (attempt: AttemptProgress): AttemptProgress => ({
  ...attempt,
  progress: 1,
  lastActivityAt: now(),
  completedAt: attempt.completedAt ?? now(),
});

const isEnough = (seconds: number, lengthSeconds: number, percent: number): boolean => {
  const needed = (lengthSeconds * percent) / FULL;
  return seconds >= Math.max(needed - GRACE_SECONDS, needed / 2);
};

const shareOf = ({ state, attempt }: MyItem): number =>
  state === 'completed' ? 1 : (attempt?.progress ?? 0);

const lastCompletion = (items: readonly MyItem[]): string | null =>
  items
    .flatMap(({ attempt }) => attempt?.completedAt ?? [])
    .sort()
    .at(-1) ?? null;

function courseState(items: readonly MyItem[], started: boolean): MyOutline['state'] {
  if (items.length > 0 && doneIn(items) === items.length) {
    return 'completed';
  }
  return started ? 'in_progress' : 'not_started';
}

/**
 * How far an author is in the lessons they look at. Only this browser tab knows it: it is told to
 * no server, and it is gone with the tab. An attempt has the id of its lesson here.
 */
export class PreviewProgress {
  private readonly kept = new Map<string, Kept>();
  private readonly openedAnyway = new Set<string>();

  /** The server's answer to opening a lesson, with what this tab knows of it. */
  opened(answer: ItemLaunchResponse): ItemLaunchResponse {
    const { id } = answer.item;
    const held = this.kept.get(id);
    // The end of what was opened is counted from here, by the server's clock.
    const { lastActivityAt } = answer.attempt;
    const before = { ...(held?.attempt ?? begun(id)), lastActivityAt };
    const attempt = answer.attempt.completedAt === null ? before : finished(before);
    const next = goingOn(held, answer);
    this.kept.set(id, { attempt, ...next });
    return { ...answer, attempt, resumePositionSeconds: next.positionSeconds };
  }

  /** A page on another site was opened in a new tab, which says nothing to this one. */
  sentTo({ id, completion }: Pick<MyItem, 'id' | 'completion'>): void {
    const attempt = this.kept.get(id)?.attempt ?? begun(id);
    this.keep(id, completion?.rule === 'on_open' ? finished(attempt) : attempt);
  }

  /** Null for a lesson that was not opened in this tab. */
  finish(attemptId: string): AttemptProgress | null {
    const held = this.kept.get(attemptId);
    return held ? this.keep(attemptId, finished(held.attempt)) : null;
  }

  /** What a player reports of a video. The parts that were seen count, each once. */
  watched(attemptId: string, report: ProgressReportBody): AttemptProgress | null {
    const held = this.kept.get(attemptId);
    if (!held) {
      return null;
    }
    if (isOfAnother(report, held)) {
      return held.attempt;
    }
    held.positionSeconds = report.positionSeconds;
    const attempt = { ...held.attempt, timeSpentSeconds: report.watchedSeconds };
    const { video } = held;
    if (!video?.lengthSeconds) {
      return this.keep(attemptId, attempt);
    }
    const { lengthSeconds, percent } = video;
    video.seen = joinStretches([...video.seen, ...(report.seen ?? [])], lengthSeconds);
    const seconds = report.seen ? secondsIn(video.seen) : report.watchedSeconds;
    const progress = Math.max(attempt.progress, Math.min(1, seconds / lengthSeconds));
    const isDone = attempt.completedAt === null && isEnough(seconds, lengthSeconds, percent);
    return this.keep(attemptId, {
      ...attempt,
      progress,
      ...(isDone && { completedAt: now() }),
    });
  }

  /** Opens a lesson whose turn has not come. A learner cannot do that. */
  openAnyway(itemId: string): void {
    this.openedAnyway.add(itemId);
  }

  /** The course as the server has it, for someone who has done in it what was done in this tab. */
  over(outline: MyOutline): MyOutline {
    const items = itemsOf(outline).map((item) => this.withAttempt(item));
    const waiting = this.turnsIn(items);
    const seen = new Map(items.map((item) => [item.id, this.withTurn(item, waiting)]));
    const attempts = items.flatMap(({ attempt }) => attempt ?? []);
    const required = items.filter((item) => !item.optional);
    const state = courseState(required, attempts.length > 0);
    const [latest] = attempts.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
    const progress =
      required.reduce((sum, item) => sum + shareOf(item), 0) / (required.length || 1);
    return {
      ...outline,
      state,
      completedAt: state === 'completed' ? lastCompletion(required) : null,
      itemCounts: { total: required.length, completed: doneIn(required) },
      attempt: latest ? { ...latest, progress, completedAt: null } : null,
      modules: outline.modules.map((module) => ({
        ...module,
        items: module.items.map((item) => seen.get(item.id) ?? item),
      })),
    };
  }

  private keep(itemId: string, attempt: AttemptProgress): AttemptProgress {
    const held = this.kept.get(itemId);
    this.kept.set(itemId, { positionSeconds: 0, video: null, ...held, attempt });
    return attempt;
  }

  private withAttempt(item: MyItem): MyItem {
    const attempt = this.kept.get(item.id)?.attempt;
    if (attempt === undefined) {
      return item;
    }
    return { ...item, attempt, state: attempt.completedAt ? 'completed' : 'in_progress' } as MyItem;
  }

  /**
   * What waits because of the order of the course. As for a learner, the order gives way when it
   * would leave nothing to go on with, and nobody waits for a lesson that is closed for good.
   */
  private turnsIn(items: readonly MyItem[]): ReturnType<typeof opensAfterIn> {
    const turns = opensAfterIn(items.filter((item) => item.opensAfter?.alternatives?.length !== 0));
    const rules = new Map(
      items.flatMap(({ id, opensAfter }) => {
        const left = opensAfter?.condition ? this.ruleLeft(opensAfter) : undefined;
        return left ? [[id, left] as const] : [];
      }),
    );
    const toDo = items.filter(({ state }) => state !== 'completed');
    const needed = new Set(toDo.filter(({ optional }) => !optional).map(({ id }) => id));
    // A set also goes through what is added on the way.
    for (const id of needed) {
      rules.get(id)?.alternatives?.forEach((before) => needed.add(before));
    }
    const isOpen = ({ id, opensAfter }: MyItem) => !rules.has(id) && !(opensAfter && turns.has(id));
    return toDo.some((item) => needed.has(item.id) && isOpen(item)) ? turns : new Map();
  }

  /**
   * A rule from a package asks for a result, which nobody keeps here. It is met once every lesson
   * it waits for is done in this tab. With none to wait for, the lesson is closed for good.
   */
  private ruleLeft(rule: NonNullable<MyItem['opensAfter']>): MyItem['opensAfter'] {
    const lessons = rule.alternatives ?? [rule.id];
    const isDone = (id: string) => Boolean(this.kept.get(id)?.attempt.completedAt);
    return lessons.length > 0 && lessons.every(isDone) ? undefined : rule;
  }

  /** The server says which lessons have an order: in it, all but the first one wait at the start. */
  private withTurn(item: MyItem, waiting: ReturnType<typeof opensAfterIn>): MyItem {
    if (!item.opensAfter) {
      return item;
    }
    const { opensAfter: before, ...open } = item;
    const turn = before.condition ? this.ruleLeft(before) : waiting.get(item.id);
    const after = this.openedAnyway.has(item.id) ? undefined : turn;
    return (after ? { ...open, opensAfter: after } : open) as MyItem;
  }
}
