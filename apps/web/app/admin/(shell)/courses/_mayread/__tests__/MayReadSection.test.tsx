import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { AiItem, MayReadView } from '../load';
import { MayReadSection } from '../MayReadSection';

const ITEM: AiItem = { id: 'c1', title: 'Giving feedback', kind: 'coach', allowed: [] };
const show = (view: MayReadView | null) =>
  renderInTheme(<MayReadSection courseId="c1" view={view} />);
const change = () => screen.queryByRole('link', { name: 'Change what it may read' });

afterEach(cleanup);

describe('the row on a course page', () => {
  it('says what is shared and leads to the switches', () => {
    show({ kind: 'item', item: ITEM });
    expect(screen.getByRole('region', { name: 'What it may read' })).toBeTruthy();
    expect(screen.getByText('No profile or connected app fields selected')).toBeTruthy();
    expect(change()?.getAttribute('href')).toBe('/admin/courses/c1/may-read');
    cleanup();
    show({ kind: 'item', item: { ...ITEM, allowed: ['role', 'team'] } });
    expect(screen.getByText('May read: job role, teams')).toBeTruthy();
  });

  it('explains memory even for a roleplay without any selected fields', () => {
    show({ kind: 'item', item: { ...ITEM, kind: 'roleplay' } });
    expect(screen.queryByText(/Nothing shared/)).toBeNull();
    expect(
      screen.getByText(/memory.*five lessons.*summaries.*scores.*completed courses.*dates/i),
    ).toBeTruthy();
  });

  it('says that it could not be read, never "nothing shared"', () => {
    show({ kind: 'problem', problem: { kind: 'error', requestId: null } });
    expect(screen.getByText(/could not be read/)).toBeTruthy();
    expect(screen.queryByText('No profile or connected app fields selected')).toBeNull();
  });

  it('is not there where there is nothing to decide', () => {
    show(null);
    expect(change()).toBeNull();
  });
});
