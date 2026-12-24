import { LaunchResultBody } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { readMessage, startMessage } from '../messages';

const coachReport = (objectives: unknown) => ({
  type: 'coach:assessments-skill-report',
  data: { analytics: { status: 'ready', skill_report: { avg_skill_score: 6, objectives } } },
});
const rubric = (type: string, data: object) => ({ type, data: { overall_score: 3, ...data } });

describe('the skills a session reports', () => {
  it('are a coach’s objectives, from 0 to 10', () => {
    const objectives = [
      { objective: 'Name the need', lo_confidence_score: 4 },
      { objective: 'Close', lo_confidence_score: null },
      { lo_confidence_score: 9 },
      'nothing',
    ];
    expect(readMessage('coach', coachReport(objectives))).toEqual({
      type: 'finished',
      score: 0.6,
      skills: [
        { name: 'Name the need', score: 0.4 },
        { name: 'Close', score: null },
      ],
    });
  });

  it.each([
    ['rubric_evaluation_results', (categories: object[]) => ({ categories })],
    ['evaluation_results', (categories: object[]) => ({ rubric: { categories } })],
  ])('are the categories in %s, without what was not tried', (type, wrap) => {
    const categories = [
      { name: 'discovery', name_localized: 'Discovery', score: 2, improvement: 'Ask more' },
      { name: 'Closing', score: 0, not_attempted: true },
    ];
    expect(readMessage('roleplay', rubric(type, wrap(categories)))).toEqual({
      type: 'finished',
      score: 0.6,
      skills: [{ name: 'Discovery', score: 0.4, improve: 'Ask more' }],
    });
  });

  it('fit what the API takes, however much is sent', () => {
    const one = { name: 'n'.repeat(5000), score: 99, improvement: 'i'.repeat(9000) };
    const read = readMessage(
      'roleplay',
      rubric('rubric_evaluation_results', { categories: Array.from({ length: 500 }, () => one) }),
    );
    const { score, skills } = read as LaunchResultBody;
    expect(LaunchResultBody.safeParse({ score, skills }).success).toBe(true);
  });

  it.each([undefined, 'x', {}, [null, 7]])('are left out when they are %j', (objectives) => {
    expect(readMessage('coach', coachReport(objectives))).toEqual({ type: 'finished', score: 0.6 });
  });
});

describe('what came before, in the start message', () => {
  it('goes to a coach beside its packet', () => {
    expect(startMessage('coach', 'a.b.c', '{}')).toEqual({
      type: 'coach:init',
      data: { context: '{}', metadata: { lms_packet: 'a.b.c' } },
    });
  });

  it('goes to a roleplay, with or without a packet', () => {
    expect(startMessage('roleplay', null, '{}')).toMatchObject({ data: { context: '{}' } });
    expect(startMessage('roleplay', 'a.b.c', '{}')).toMatchObject({
      data: { context: '{}', lms_packet: 'a.b.c' },
    });
  });
});
