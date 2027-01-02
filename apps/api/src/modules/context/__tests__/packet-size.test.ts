import { type ContextPacket } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { contextBytes, fitForCoach, MOST_CONTEXT_BYTES } from '../packet-size.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const many = <T>(count: number, make: (at: number) => T) =>
  Array.from({ length: count }, (_, at) => make(at));

const skills = (count: number, name = 'Skill') =>
  many(count, (at) => ({ skillId: id(at), name: `${name} ${at}`, level: 1, target: 5 }));
const records = (count: number, title = 'Record') =>
  many(count, (at) => ({ id: `r${at}`, title: `${title} ${at}` }));
const EVERY_FIELD = ['accounts', 'deals', 'docs', 'tickets'] as const;
const everyRecord = (title: string) =>
  Object.fromEntries(EVERY_FIELD.map((field) => [field, records(5, title)]));

const packet = (parts: Partial<ContextPacket> = {}): ContextPacket => ({
  version: 1,
  item: { id: id(1), kind: 'coach' },
  attemptId: id(2),
  resultUrl: 'https://lms.example.test/result',
  learner: { role: 'Account Executive', teams: ['West'] },
  weakSkills: skills(2),
  issuedAt: '2026-12-21T10:00:00.000Z',
  expiresAt: '2026-12-21T10:15:00.000Z',
  ...parts,
});

describe('a packet a coach accepts', () => {
  it('drops the oldest lessons first and omits the field when none fit', () => {
    const recentLessons = many(5, (at) => ({
      title: `${at}${'水'.repeat(119)}`,
      kind: 'lesson' as const,
      finishedOn: '2026-12-20',
      summary: '水'.repeat(160),
      summarySource: 'learner-browser' as const,
      score: 90,
    }));
    const full = packet({ item: { id: id(1), kind: 'roleplay' }, recentLessons, weakSkills: [] });
    const fit = fitForCoach(full);
    expect(fit.recentLessons).toEqual(recentLessons.slice(0, 4));
    expect(contextBytes(fit)).toBeLessThanOrEqual(MOST_CONTEXT_BYTES);
    const context = everyRecord('x'.repeat(168));
    const tight = fitForCoach({ ...full, context });
    expect(tight).not.toHaveProperty('recentLessons');
    expect(tight.context).toEqual(context);
  });

  it('is left as it is while it fits', () => {
    const small = packet({ context: { deals: records(5) }, locale: 'en-US' });
    expect(fitForCoach(small)).toEqual(small);
  });

  it('is measured by what the coach keeps, so not by its links', () => {
    const url = `https://crm.example.test/${'a'.repeat(2000)}`;
    const linked = packet({ context: { deals: records(5).map((one) => ({ ...one, url })) } });
    expect(contextBytes(linked)).toBeLessThan(500);
    expect(fitForCoach(linked)).toEqual(linked);
  });

  it('gives up the smallest gaps before any record', () => {
    const context = everyRecord('t'.repeat(100));
    const { weakSkills, ...rest } = fitForCoach(packet({ weakSkills: skills(90), context }));
    expect(contextBytes({ ...rest, weakSkills })).toBeLessThanOrEqual(MOST_CONTEXT_BYTES);
    expect(rest.context).toEqual(context);
    expect(weakSkills.length).toBeGreaterThan(5);
    expect(weakSkills).toEqual(skills(90).slice(0, weakSkills.length));
  });

  it('gives up the oldest records next, and keeps what a coach reads of the learner', () => {
    const full = packet({
      learner: { teams: many(40, (at) => `${'क'.repeat(60)} ${at}`) },
      weakSkills: skills(40, 'क'.repeat(100)),
      context: everyRecord('t'.repeat(100)),
    });
    const { learner, weakSkills, context } = fitForCoach(full);
    expect(learner.teams).toHaveLength(5);
    expect(weakSkills).toHaveLength(5);
    for (const field of EVERY_FIELD) {
      expect(context?.[field]?.[0]).toEqual(full.context?.[field]?.[0]);
      expect(context?.[field]?.length ?? 0).toBeLessThan(5);
    }
  });

  it('never has a list of more than 100, however short', () => {
    const { learner, weakSkills } = fitForCoach(
      packet({ learner: { teams: many(150, () => 't') }, weakSkills: skills(150, '') }),
    );
    expect(learner.teams?.length).toBeLessThanOrEqual(100);
    expect(weakSkills.length).toBeLessThanOrEqual(100);
  });

  it.each(['a', 'क', '😀', '"'])(
    'fits when everything in it is as long as can be, in %s',
    (one) => {
      const name = one.repeat(200 / one.length);
      const fitting = fitForCoach(
        packet({
          learner: { role: name, teams: many(200, () => name) },
          weakSkills: skills(200, name),
          context: everyRecord(name),
          locale: 'en-US',
        }),
      );
      expect(contextBytes(fitting)).toBeLessThanOrEqual(MOST_CONTEXT_BYTES);
      expect(fitting.learner.role).toBe(name);
    },
  );
});
