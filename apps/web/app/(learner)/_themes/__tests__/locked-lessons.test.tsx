import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inOrder, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyOutline } from '../../../_api/my-outline';
import { toCourse } from '../../_learning/from-outline';
import { THEMES } from '../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const rowOf = (title: string) => screen.getByText(title).closest('li')!;
const openPractice = () => {
  const fold = screen.queryByRole('button', { name: /^(\d )?Practice/ });
  if (fold) {
    fireEvent.click(fold);
  }
};

afterEach(cleanup);

describe.each(THEMES)('a locked lesson in the course screen of $name', ({ Course }) => {
  const show = (data: MyOutline) => {
    renderInTheme(<Course course={toCourse(data, null)} />);
    openPractice();
  };

  it('says what it opens after and has no link', () => {
    show(inOrder());
    const row = rowOf('Our pricing page');
    expect(row.textContent).toContain('Opens after Price objections');
    expect(row.querySelector('a')).toBeNull();
  });

  it('waits for nothing once access to the course ended: none of them opens', () => {
    show({ ...inOrder(), available: false, ended: true, endsAt: '2026-01-08T23:59:59.000Z' });
    const row = rowOf('Our pricing page');
    expect(row.textContent).not.toContain('Opens after');
    expect(row.querySelector('a')).toBeNull();
  });

  it('is as any other where the course has no order', () => {
    show(outline());
    expect(rowOf('Our pricing page').querySelector('a')).toBeTruthy();
    expect(screen.queryByText(/Opens after/)).toBeNull();
  });
});
