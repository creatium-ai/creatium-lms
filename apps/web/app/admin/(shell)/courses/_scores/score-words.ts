import type { ReportedScore } from '@open-lms/contracts';

/** What content reported about how well someone did, ready to be read. */
export interface Score {
  key: string;
  /** The lesson. Null for a course that is not made of modules. */
  lesson: string | null;
  /** "85%" or "17 points". Null where the content only said whether they passed. */
  amount: string | null;
  verdict: ReportedScore['verdict'];
  /** False while it may still change. */
  final: boolean;
}

const VERDICT = { passed: 'Passed', failed: 'Failed' } as const;
const WHOLE = 100;
/** Digits a fraction is good for: 0.29 * 100 is 28.999999999999996. */
const SURE_DIGITS = 12;

/** Rounded down, so 100% is only said of all of it. It may be under 0% or over 100%. */
const percentText = (share: number): string =>
  `${Math.floor(Number((share * WHOLE).toPrecision(SURE_DIGITS)))}%`;

const pointsText = (points: number): string =>
  `${points.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${points === 1 ? 'point' : 'points'}`;

function amountOf({ scaled, raw }: ReportedScore): string | null {
  if (scaled !== null) {
    return percentText(scaled);
  }
  // Nobody knows out of how many, so that is not said.
  return raw === null ? null : pointsText(raw);
}

/** One line for each score that says something, in the order of the course. */
export const toScores = (scores: readonly ReportedScore[]): Score[] =>
  scores
    .map((score) => ({
      key: score.item?.id ?? 'course',
      lesson: score.item?.title ?? null,
      amount: amountOf(score),
      verdict: score.verdict,
      final: score.final,
    }))
    .filter(({ amount, verdict }) => amount !== null || verdict !== null);

const soFar = ({ final }: Score): string => (final ? '' : ' so far');

/** The score in two parts, of which one may be missing. The last one says that it may change. */
export function scoreParts(score: Score): Pick<Score, 'amount'> & { verdict: string | null } {
  const { amount, verdict } = score;
  return verdict === null
    ? { amount: `${amount ?? ''}${soFar(score)}`, verdict: null }
    : { amount, verdict: `${VERDICT[verdict]}${soFar(score)}` };
}

/** "85%, passed", "17 points so far", "Failed". */
export function scoreText(score: Score): string {
  const { amount, verdict } = scoreParts(score);
  return amount !== null && verdict !== null
    ? `${amount}, ${verdict.toLowerCase()}`
    : (amount ?? verdict ?? '');
}

/** The same in a line that says other things too, with the lesson it is from. */
export const scoreNote = (score: Score): string =>
  `Score${score.lesson === null ? '' : ` in ${score.lesson}`}: ${scoreText(score)}`;

export const SCORES_COPY = { lesson: 'Lesson', score: 'Score' } as const;
export const scoresCount = (count: number): string => `${count} scores`;
export const scoresOf = (name: string): string => `Scores of ${name}`;
export const scoresIn = (course: string): string => `Scores in ${course}`;
