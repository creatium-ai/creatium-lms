import {
  MAX_PRACTICE_SKILLS,
  type LaunchResultBody,
  type PracticeSkill,
} from '@open-lms/contracts';

export type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const fieldsOf = (value: unknown): Fields => (isFields(value) ? value : {});
export const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** From 0 to 1, or undefined when it is not a score on a known scale. */
export const shareOf = (score: unknown, top: unknown): number | undefined =>
  isNumber(score) && isNumber(top) && top > 0 ? Math.min(1, Math.max(0, score / top)) : undefined;

// The API takes no more than this, and one long line must not cost the learner their result.
const NAME = 200;
const IMPROVE = 1000;

const textOf = (value: unknown, most: number): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.slice(0, most) : undefined;

function skillOf(name: unknown, score: number | undefined, improve?: unknown): PracticeSkill[] {
  const named = textOf(name, NAME);
  const said = textOf(improve, IMPROVE);
  return named === undefined
    ? []
    : [{ name: named, score: score ?? null, ...(said !== undefined && { improve: said }) }];
}

const listOf = (value: unknown): Fields[] =>
  Array.isArray(value) ? value.filter(isFields).slice(0, MAX_PRACTICE_SKILLS) : [];

// Keep the score and as much feedback as fits the browser's keepalive limit.
export function keepaliveResult(body: LaunchResultBody): LaunchResultBody {
  if (!body.skills?.length) {
    return body;
  }
  const encoder = new TextEncoder();
  const skills = [...body.skills];
  const result = { ...body, skills };
  while (skills.length && encoder.encode(JSON.stringify(result)).byteLength > 64 * 1024) {
    skills.pop();
  }
  return result;
}

type Answer = { ok: true } | { ok: false; failure: { status: number } };
const isRefused = (answer: Answer): boolean => !answer.ok && answer.failure.status === 400;

/** An older API rejects the skills field. Preserve completion even without a score. */
export async function sendReport<Sent extends Answer>(
  body: LaunchResultBody,
  send: (report: LaunchResultBody) => Promise<Sent>,
): Promise<Sent> {
  const answer = await send(keepaliveResult(body));
  return isRefused(answer) && body.skills !== undefined ? send({ score: body.score }) : answer;
}

/** The objectives of a coach's skill report. */
export const coachSkills = (report: Fields, top: number): PracticeSkill[] =>
  listOf(report.objectives).flatMap((one) =>
    skillOf(one.objective, shareOf(one.lo_confidence_score, top)),
  );

/** The categories of a roleplay's evaluation, under either name it sends them by. */
export function roleplaySkills(data: Fields, top: unknown): PracticeSkill[] {
  const categories = Array.isArray(data.categories)
    ? data.categories
    : fieldsOf(data.rubric).categories;
  return listOf(categories)
    .filter((one) => one.not_attempted !== true && one.attempted !== false)
    .flatMap((one) =>
      skillOf(one.name_localized ?? one.name, shareOf(one.score, top), one.improvement),
    );
}
