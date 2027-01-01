import { MAX_PAGE_SIZE, MAX_SCORE, type ReportedScore } from '@open-lms/contracts';
import { type Database, type KeptResult, listKeptResults } from '@open-lms/db';
import { type cmi5, lti, type scorm } from '@open-lms/standards';
import { outcomeOf } from '../cmi5/outcome.js';

type Reported = Omit<ReportedScore, 'item'>;

type Judged = Pick<scorm.ScormOutcome, 'success' | 'scoreRaw' | 'scoreScaled'>;

function fromPackage({ success, scoreRaw, scoreScaled }: Judged, completed: boolean): Reported {
  const verdict = success === 'unknown' ? null : success;
  // Until then the content is still counting: a first right answer may be 25%.
  const final = completed || verdict !== null;
  return { scaled: scoreScaled, raw: scoreRaw, verdict, final };
}

// LTI has no pass mark, so a tool never says whether someone passed.
function fromTool(kept: NonNullable<KeptResult['lti']>): Reported {
  const { scoreScaled, final } = lti.scoreOutcome(kept);
  return { scaled: scoreScaled, raw: kept.scoreGiven, verdict: null, final };
}

/** It is final once the learner passed, or has no try left to do better. */
function fromQuestions(kept: KeptResult): Reported | null {
  if (!kept.questions || kept.questions.score === null) {
    return null;
  }
  const { score, passed } = kept.questions;
  return {
    scaled: score / MAX_SCORE,
    raw: score,
    verdict: passed ? 'passed' : 'failed',
    final: kept.completedAt !== null || kept.outOfTries,
  };
}

/** It is final once the work is accepted: until then the learner may hand in again. */
function fromTrainer({ score, decision }: NonNullable<KeptResult['handIn']>): Reported {
  const scaled = score === null ? null : score / MAX_SCORE;
  return { scaled, raw: score, verdict: null, final: decision === 'accept' };
}

/** It stands, whatever the lesson reports later, until a trainer corrects it again. */
const fromCorrection = (score: number): Reported => ({
  scaled: score / MAX_SCORE,
  raw: score,
  verdict: null,
  final: true,
  corrected: true,
});

function reportedBy(kept: KeptResult): Reported | null {
  const { scorm: run, cmi5: played, lti: result, handIn, completedAt } = kept;
  const completed = completedAt !== null;
  if (kept.corrected !== null) {
    return fromCorrection(kept.corrected);
  }
  if (run) {
    return fromPackage(run, completed);
  }
  if (played) {
    return fromPackage(outcomeOf(played.record as cmi5.Cmi5Registration), completed);
  }
  if (result) {
    return fromTool(result);
  }
  return handIn ? fromTrainer(handIn) : fromQuestions(kept);
}

/** What one attempt reported, as everyone is told it. Empty when that is nothing. */
export function toScore(kept: KeptResult): ReportedScore[] {
  const reported = reportedBy(kept);
  const says = reported && (reported.scaled ?? reported.raw ?? reported.verdict) !== null;
  return says ? [{ item: kept.item, ...reported }] : [];
}

// Everyone's score names its lesson, and a file is made from all of them: one lesson, one object.
function oncePerItem(): (item: KeptResult['item']) => KeptResult['item'] {
  const seen = new Map<string, KeptResult['item']>();
  return (item) => {
    if (item && !seen.has(item.id)) {
      seen.set(item.id, item);
    }
    return item && (seen.get(item.id) ?? item);
  };
}

/**
 * Someone who renewed a certificate has a score for each round of a lesson, the newest first. The
 * newest final one counts, so the one from before stands until the lesson has a new one.
 */
function onePerLesson(scores: readonly ReportedScore[]): ReportedScore[] {
  const chosen = new Map<string | null, ReportedScore>();
  for (const score of scores) {
    const key = score.item && score.item.id;
    const before = chosen.get(key);
    if (!before || (!before.final && score.final)) {
      chosen.set(key, score);
    }
  }
  return [...chosen.values()];
}

/** What a lesson reported of one enrolment, as if nobody had corrected it. */
export async function uncorrectedScore(
  db: Database,
  organisationId: string,
  { enrolmentId, itemId }: { enrolmentId: string; itemId: string | null },
): Promise<Reported | null> {
  const kept = await listKeptResults(db, organisationId, [enrolmentId]);
  const ofLesson = kept
    .filter(({ item }) => (item?.id ?? null) === itemId)
    .flatMap((one) => toScore({ ...one, corrected: null }));
  const [score] = onePerLesson(ofLesson);
  if (!score) {
    return null;
  }
  const { item: _item, ...reported } = score;
  return reported;
}

type Scored<T> = T & { scores: ReportedScore[] };

async function scoredAtOnce<T extends { enrolmentId: string }>(
  db: Database,
  organisationId: string,
  items: readonly T[],
): Promise<Scored<T>[]> {
  const ids = items.map(({ enrolmentId }) => enrolmentId);
  const scores = new Map(ids.map((id): [string, ReportedScore[]] => [id, []]));
  const itemOf = oncePerItem();
  for (const kept of await listKeptResults(db, organisationId, ids)) {
    scores.get(kept.enrolmentId)?.push(...toScore({ ...kept, item: itemOf(kept.item) }));
  }
  return items.map((item) => ({
    ...item,
    scores: onePerLesson(scores.get(item.enrolmentId) ?? []),
  }));
}

// What is kept of a lesson is far larger than its score, and a file holds thousands of people.
const AT_ONCE = MAX_PAGE_SIZE;

/** Adds to each enrolment what its content reported. A page is one read, a file one after another. */
export async function withScores<T extends { enrolmentId: string }>(
  db: Database,
  organisationId: string,
  items: readonly T[],
): Promise<Scored<T>[]> {
  const scored: Scored<T>[] = [];
  for (let start = 0; start < items.length; start += AT_ONCE) {
    const some = items.slice(start, start + AT_ONCE);
    scored.push(...(await scoredAtOnce(db, organisationId, some)));
  }
  return scored;
}
