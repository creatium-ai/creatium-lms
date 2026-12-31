import { describe, expect, it } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { changed, done, inOrder, ITEMS, only, outline } from '../../../../test/outline';
import type { MyOutline } from '../../../_api/my-outline';
import { toCourse } from '../../_learning/from-outline';
import { homeModules } from '../home-modules';

const cardsOf = (from: MyOutline) =>
  (homeModules(toCourse(from, null)).modules ?? []).map(({ title, state, percent, href }) => [
    title,
    state,
    percent,
    href.split('/').at(-1),
  ]);

describe('the modules beside the course', () => {
  it('keeps a module current when its optional lesson unlocks the next module', () => {
    const data = changed(inOrder(), (item) => ({
      ...item,
      optional: item.id === ITEMS.objections,
    }));
    expect(cardsOf(data)[0]?.slice(1)).toEqual(['current', 100, ITEMS.objections]);
  });

  it('gives full credit when only an optional video is left in a module', () => {
    const data = changed(outline(), (item) => ({
      ...item,
      optional: item.id === ITEMS.objections,
    }));
    expect(cardsOf(data)[0]?.slice(1, 3)).toEqual(['done', 100]);
    expect(cardsOf(data)[1]?.[1]).toBe('current');
  });

  it('counts the lessons of a module that has only optional ones, and says so', () => {
    const cards = (from: MyOutline) => homeModules(toCourse(from, null)).modules;
    const data = changed(outline(), (item) => ({
      ...item,
      optional: item.id === ITEMS.welcome || item.id === ITEMS.objections,
    }));
    expect(cards(data)?.[0]).toMatchObject({ optional: true, state: 'started', percent: 50 });
    expect(cardsOf(data)[0]?.[3]).toBe(ITEMS.objections);
    expect(cards(data)?.[1]).not.toHaveProperty('optional');
    const all = changed(data, (item) => (item.optional ? done(item) : item));
    expect(cards(all)?.[0]).toMatchObject({ optional: true, state: 'done', percent: 100 });
  });

  it('opens the second optional lesson when another module needs it', () => {
    const data = changed(inOrder(), (item) => ({
      ...item,
      optional: item.id === ITEMS.welcome || item.id === ITEMS.objections,
      state: 'not_started',
      attempt: null,
    }));
    expect(cardsOf(data)[0]).toEqual(['The basics', 'current', 0, ITEMS.objections]);
  });

  it('has one current module, and each leads to its next lesson', () => {
    expect(cardsOf(outline())).toEqual([
      ['The basics', 'current', 50, ITEMS.objections],
      ['Practice', 'not_started', 0, ITEMS.pricing],
    ]);
  });

  it('counts how far a lesson is, as the server does, and moves on when a module is done', () => {
    const half = changed(outline(), (item) =>
      item.id === ITEMS.objections
        ? { ...item, state: 'in_progress', attempt: attemptProgress({ progress: 0.5 }) }
        : item,
    );
    expect(cardsOf(half)[0]).toEqual(['The basics', 'current', 75, ITEMS.objections]);
    const after = changed(outline(), (item) => (item.id === ITEMS.objections ? done(item) : item));
    expect(cardsOf(after)).toEqual([
      ['The basics', 'done', 100, ITEMS.welcome],
      ['Practice', 'current', 0, ITEMS.pricing],
    ]);
  });

  it('is not all of a module while a lesson in it is not completed', () => {
    const full = changed(outline(), (item) => ({
      ...item,
      state: 'in_progress',
      attempt: attemptProgress({ progress: 1 }),
    }));
    expect(cardsOf(full).map(([, , percent]) => percent)).toEqual([99, 99]);
  });

  it('leads to a lesson added to a finished course, and has no current one without it', () => {
    const finished = { state: 'completed', completedAt: '2026-12-08T09:00:00.000Z' } as const;
    const statesOf = (from: MyOutline) => cardsOf(from).map(([, state]) => state);
    expect(statesOf(outline(finished))).toEqual(['current', 'not_started']);
    expect(statesOf(changed(outline(finished), done))).toEqual(['done', 'done']);
  });

  it('shows the lessons of a course that was never divided, and none for a single one', () => {
    const [first] = outline().modules;
    const plain = homeModules(toCourse(outline({ modules: [{ ...first!, title: null }] }), null));
    expect(plain.unit).toBe('Lessons');
    expect(plain.modules?.map(({ title }) => title)).toEqual(['Welcome', 'Price objections']);
    expect(cardsOf(only(ITEMS.welcome))).toEqual([]);
  });
});
