import type { CourseGlossary } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { revalidatePath } from 'next/cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import {
  addTerm,
  declineTerm,
  fetchGlossary,
  removeTerm,
  saveGlossarySettings,
  saveTerm,
} from '../../../../../_api/course-glossary';
import { GLOSSARY_COPY as C, wrongText } from '../copy';
import { loadGlossaryCard } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../../../../_api/course-glossary', () => ({
  addTerm: vi.fn(),
  declineTerm: vi.fn(),
  fetchGlossary: vi.fn(),
  removeTerm: vi.fn(),
  saveGlossarySettings: vi.fn(),
  saveTerm: vi.fn(),
}));

const termId = 'a47a47a4-0000-4000-8000-000000000001';
const MARKUP = { id: termId, term: 'Markup', meaning: 'Added to the cost' };
const place = { courseId: COURSE_ID, termId };
const conflict = (...paths: string[]) => ({ ok: false, kind: 'conflict', paths }) as const;

async function show(more: Partial<CourseGlossary> = {}) {
  const data = { suggestions: false, terms: [], waiting: [], waitingCount: 0, ...more };
  vi.mocked(fetchGlossary).mockResolvedValueOnce({ ok: true, data });
  renderInTheme(await loadGlossaryCard(COURSE_ID));
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const write = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const alert = async () => (await screen.findByRole('alert')).textContent;
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

describe('the glossary of a course for its authors', () => {
  it('has suggestions off until they are turned on', async () => {
    vi.mocked(saveGlossarySettings).mockResolvedValue({ ok: true, data: { suggestions: true } });
    await show();
    const choice = screen.getByRole('switch', { name: C.suggestions });
    expect(choice.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(choice);
    await waitFor(() => expect(revalidatePath).toHaveBeenCalled());
    expect(saveGlossarySettings).toHaveBeenCalledWith(COURSE_ID, { suggestions: true });
  });

  it('adds a term, and says when it is there already', async () => {
    vi.mocked(addTerm)
      .mockResolvedValueOnce(conflict('body.term'))
      .mockResolvedValueOnce({ ok: true, data: MARKUP });
    await show();
    press(C.newTitle);
    write(C.term, 'Markup');
    write(C.meaning, 'Added to the cost');
    press(C.save);
    expect(await alert()).toBe(wrongText('known'));
    press(C.save);
    await closed();
    const [first, second] = vi.mocked(addTerm).mock.calls;
    expect(first).toEqual([
      COURSE_ID,
      { id: expect.any(String), term: 'Markup', meaning: 'Added to the cost' },
    ]);
    expect(second).toEqual(first);
  });

  it('accepts a suggestion with the words of the author', async () => {
    vi.mocked(saveTerm).mockResolvedValue({ ok: true, data: MARKUP });
    await show({ waiting: [MARKUP], waitingCount: 1 });
    expect(screen.queryByRole('button', { name: 'Edit Markup' })).toBeNull();
    press('Review Markup');
    write(C.meaning, 'Put on top of the cost');
    press(C.accept);
    await closed();
    expect(saveTerm).toHaveBeenCalledWith(place, {
      ...{ term: 'Markup', meaning: 'Put on top of the cost' },
      was: { term: 'Markup', meaning: 'Added to the cost', waiting: true },
    });
  });

  it('declines a suggestion, and says when somebody else decided first', async () => {
    vi.mocked(declineTerm)
      .mockResolvedValueOnce(conflict('waiting'))
      .mockResolvedValueOnce({ ok: true, data: null });
    await show({ waiting: [MARKUP], waitingCount: 1 });
    press('Review Markup');
    press(C.decline);
    expect(await alert()).toBe(wrongText('changed'));
    press(C.decline);
    await closed();
    expect(declineTerm).toHaveBeenCalledWith(place);
  });

  it('deletes a term, also one that is gone already', async () => {
    vi.mocked(removeTerm).mockResolvedValue({ ok: false, kind: 'not_found' });
    await show({ terms: [MARKUP] });
    press('Delete Markup');
    const asked = screen.getByRole('alertdialog');
    fireEvent.click(within(asked).getByRole('button', { name: C.remove }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(removeTerm).toHaveBeenCalledWith(place);
  });

  it('shows a part of a long list, and finds a term in all of it', async () => {
    const terms = Array.from({ length: 12 }, (_, at) => ({
      ...{ id: `${at}`, term: `Term ${at}`, meaning: 'Words' },
    }));
    await show({ terms });
    const list = screen.getByRole('list', { name: C.terms });
    expect(within(list).getAllByRole('listitem')).toHaveLength(8);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'term 11' } });
    expect(
      within(list)
        .getAllByRole('heading')
        .map((one) => one.textContent),
    ).toEqual(['Term 11']);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    press(C.all);
    expect(within(list).getAllByRole('listitem')).toHaveLength(12);
  });
});
