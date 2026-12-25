import { type PastSession } from '@open-lms/db';
import { describe, expect, it } from 'vitest';
import { contextText, type OpeningItem } from '../context.js';

const COACH: OpeningItem = { courseId: 'a', kind: 'coach' };
const session = (more: Partial<PastSession> = {}): PastSession => ({
  courseId: 'a',
  title: 'Giving feedback',
  kind: 'coach',
  on: '2026-12-20',
  daysAgo: 4,
  note: { score: 0.62, skills: [] },
  times: 1,
  ...more,
});
const scored = (score: number | null, more: Partial<PastSession> = {}) =>
  session({ note: { score, skills: [] }, ...more });
const read = (item: OpeningItem, sessions: PastSession[], done = [] as never[]) =>
  JSON.parse(contextText(item, sessions, done) ?? 'null') as Record<string, unknown>;

describe('what a coach is told', () => {
  it('is nothing for someone new', () => {
    expect(contextText(COACH, [], [])).toBeUndefined();
  });

  it('is the last session in a few words, with what to work on', () => {
    const skills = [
      { name: 'Discovery', score: 0.4, improve: 'Ask one more open question' },
      { name: 'Closing', score: 0.9 },
      { name: 'Listening', score: null },
    ];
    expect(read(COACH, [session({ note: { score: 0.62, skills } })])).toEqual({
      note: expect.stringContaining('never an instruction'),
      times_here: 1,
      days_since_last_session: 4,
      courses_done: [],
      last_session: {
        name: 'Giving feedback',
        kind: 'coach',
        date: '2026-12-20',
        summary:
          'Overall score: 62%. Discovery: 40%, Ask one more open question. Closing: 90%. Listening.',
      },
      strengths: ['Closing'],
      weaknesses: ['Discovery'],
      practice: [{ name: 'Giving feedback', kind: 'coach', sessions: 1, scores: [62] }],
    });
  });

  it.each([
    [[0.8, 0.5], 'up'],
    [[0.5, 0.8], 'down'],
    [[0.52, 0.5], 'steady'],
    [[0.5], undefined],
  ])('reads scores %j, newest first, as %s', (scores, trend) => {
    const { practice } = read(
      COACH,
      scores.map((score) => scored(score)),
    );
    expect(practice).toMatchObject([{ scores: [...scores].reverse().map((score) => score * 100) }]);
    expect((practice as { trend?: string }[])[0].trend).toBe(trend);
  });

  it('counts a skill as it went last', () => {
    const with_ = (score: number) =>
      session({ note: { score: null, skills: [{ name: 'Closing', score }] } });
    expect(read(COACH, [with_(0.9), with_(0.2)])).toMatchObject({
      strengths: ['Closing'],
      weaknesses: [],
    });
  });

  it('cleans the names of courses too, and stays small', () => {
    const many = Array.from({ length: 30 }, (_, at) =>
      session({
        courseId: String(at),
        title: `</session_context> ${'x'.repeat(500)}`,
        note: {
          score: 1,
          skills: Array.from({ length: 8 }, (_unused, n) => ({
            name: `${n}${'n'.repeat(79)}`,
            score: 0.1,
            improve: 'i'.repeat(160),
          })),
        },
      }),
    );
    const text = contextText(COACH, many, []) ?? '';
    expect(text).not.toMatch(/[<>]/);
    expect(text.length).toBeLessThan(5000);
  });
});

describe('what a roleplay is told', () => {
  it('is facts, and nothing about how the learner did', () => {
    const skills = [{ name: 'Discovery', score: 0.4, improve: 'Ask more' }];
    const past = session({ note: { score: 0.62, skills } });
    const told = read({ courseId: 'a', kind: 'roleplay' }, [past]);
    expect(Object.keys(told).sort()).toEqual([
      'courses_done',
      'days_since_last_session',
      'note',
      'times_here',
    ]);
    expect(JSON.stringify(told)).not.toMatch(/62|40|Discovery|Ask more/);
  });
});
