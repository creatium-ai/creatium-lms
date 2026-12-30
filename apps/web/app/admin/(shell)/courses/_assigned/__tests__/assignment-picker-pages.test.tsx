import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findAudiencesAction, findCoursesAction } from '../../_actions/actions';
import type { Audience, AudiencesFound } from '../../_actions/assign';
import { useAmongPages } from '../../_learners/useAmongPages';
import { useAudiencePages } from '../useAudiencePages';
import { useCoursePages } from '../useCoursePages';

vi.mock('../../_actions/actions', () => ({
  findAudiencesAction: vi.fn(),
  findCoursesAction: vi.fn(),
}));

const audiences = vi.mocked(findAudiencesAction);
const courses = vi.mocked(findCoursesAction);
const request = { query: 'Safety', page: 1, pageSize: 1 };
const group = (name: string): Audience => ({ kind: 'group', id: 'group', name, memberCount: 1 });
const audiencePage = (items: Audience[], next: string | null): AudiencesFound => ({
  kind: 'found',
  groups: { items, next },
  units: { items: [], next: null },
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('late pages in the assignment pickers', () => {
  it('keeps the current audience and cursor when the same search finishes out of order', async () => {
    const old = Promise.withResolvers<Awaited<ReturnType<typeof findAudiencesAction>>>();
    const current = group('Safety team');
    audiences
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(audiencePage([current], 'current'))
      .mockResolvedValueOnce(audiencePage([], null));
    const cancelled = new AbortController();
    const { loadPage, found } = renderHook(() => useAudiencePages()).result.current;
    const late = Promise.allSettled([loadPage({ ...request, signal: cancelled.signal })]);
    cancelled.abort();
    const signal = new AbortController().signal;
    await loadPage({ ...request, signal });
    old.resolve(audiencePage([group('Old Safety team')], 'old'));
    await late;
    await loadPage({ ...request, page: 2, signal });

    expect({ selected: found(current.id), request: audiences.mock.lastCall }).toEqual({
      selected: current,
      request: ['Safety', { groups: { after: 'current' }, units: 'skip' }],
    });
  });

  it('keeps the current course and cursor when the same search finishes out of order', async () => {
    const old = Promise.withResolvers<Awaited<ReturnType<typeof findCoursesAction>>>();
    const current = { id: 'course', title: 'Safety', published: true };
    courses
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ kind: 'found', items: [current], next: 'current' })
      .mockResolvedValueOnce({ kind: 'found', items: [], next: null });
    const cancelled = new AbortController();
    const { loadPage, found } = renderHook(() => useCoursePages()).result.current;
    const late = Promise.allSettled([loadPage({ ...request, signal: cancelled.signal })]);
    cancelled.abort();
    const signal = new AbortController().signal;
    await loadPage({ ...request, signal });
    old.resolve({
      kind: 'found',
      items: [{ ...current, title: 'Old safety', published: false }],
      next: 'old',
    });
    await late;
    await loadPage({ ...request, page: 2, signal });

    expect({ selected: found(current.id), request: courses.mock.lastCall }).toEqual({
      selected: current,
      request: ['Safety', 'current'],
    });
  });

  it('does not make an aborted group selectable through the learner filter', async () => {
    const old = Promise.withResolvers<Awaited<ReturnType<typeof findAudiencesAction>>>();
    audiences.mockReturnValueOnce(old.promise).mockResolvedValueOnce(audiencePage([], null));
    const cancelled = new AbortController();
    const { loadPage, among } = renderHook(() => useAmongPages(null, true)).result.current;
    const late = Promise.allSettled([loadPage({ ...request, signal: cancelled.signal })]);
    cancelled.abort();
    await loadPage({ ...request, signal: new AbortController().signal });
    old.resolve(audiencePage([group('Old Safety group')], null));
    await late;

    expect(among('group')).toBeUndefined();
    expect(among('everyone')).toBeNull();
  });
});
