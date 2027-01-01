import type { MyGlossary } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { suggestTerm } from '../../_client/glossary';
import { GLOSSARY_COPY as C, notSentText } from '../copy';
import { GlossaryCard } from '../GlossaryCard';

vi.mock('../../_client/glossary', () => ({ suggestTerm: vi.fn() }));
const send = vi.mocked(suggestTerm);

const COURSE = '11111111-0000-4000-8000-000000000001';
const term = (name: string) => ({ id: name, term: name, meaning: `About ${name}` });
const glossary = (more: Partial<MyGlossary> = {}): MyGlossary => ({
  ...{ suggestions: false, terms: [term('Margin')], mine: [] },
  ...more,
});
const show = (more?: Partial<MyGlossary>) =>
  renderInTheme(<GlossaryCard courseId={COURSE} glossary={glossary(more)} />);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const write = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const terms = () => screen.queryAllByRole('term').map((one) => one.textContent);

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

describe('the glossary of a course for a learner', () => {
  it('is not there with nothing to read or to suggest', () => {
    show({ terms: [] });
    expect(screen.queryByText(C.title)).toBeNull();
  });

  it('still shows what the person has waiting once suggestions are off', () => {
    show({ terms: [], mine: [{ ...term('Markup'), declined: false }] });
    press(C.open);
    expect(terms()).toEqual(['Markup']);
    expect(screen.getByText(C.waiting)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.suggest })).toBeNull();
  });

  it('lists the terms, and offers no suggesting where that is off', () => {
    show();
    press(C.open);
    expect(terms()).toEqual(['Margin']);
    expect(screen.queryByRole('button', { name: C.suggest })).toBeNull();
  });

  it('finds a term by its words and by what it means', () => {
    const names = ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'];
    show({ terms: names.map(term) });
    press(C.open);
    const search = screen.getByRole('searchbox', { name: C.search });
    fireEvent.change(search, { target: { value: ' about b' } });
    expect(terms()).toEqual(['B1']);
    fireEvent.change(search, { target: { value: 'nothing' } });
    expect(screen.getByText(C.noMatch)).toBeTruthy();
  });

  it('sends a suggestion once, and then shows it as waiting', async () => {
    const mine = [
      { ...term('Markup'), declined: false },
      { ...term('Old'), declined: true },
    ];
    send
      .mockResolvedValueOnce({
        ok: false,
        failure: { code: 'offline', status: 0, requestId: null },
      })
      .mockResolvedValueOnce({ ok: true, data: glossary({ suggestions: true, mine }) });
    show({ suggestions: true });
    press(C.open);
    press(C.suggest);
    write(C.term, ' Markup ');
    write(C.meaning, 'Added to the cost');
    press(C.send);
    expect((await screen.findByRole('alert')).textContent).toContain('safe to try again');
    press(C.send);
    expect(await screen.findByText(C.waiting)).toBeTruthy();
    expect(screen.getByText(C.declined)).toBeTruthy();
    const [first, second] = send.mock.calls;
    expect(first).toEqual([
      COURSE,
      { id: expect.any(String), term: 'Markup', meaning: 'Added to the cost' },
    ]);
    expect(second).toEqual(first);
  });

  it('says why a suggestion was not taken', () => {
    const say = (status: number, ...paths: string[]) =>
      notSentText({ code: 'x', status, requestId: null, paths });
    expect(say(409, 'body.term')).toContain('already');
    expect(say(409, 'suggestions')).toContain('does not take suggestions');
    expect(say(429, 'waiting')).toContain('5 suggestions waiting');
    expect(say(429)).toContain('10 terms a day');
    expect(say(404)).toContain('do not have this course');
  });
});
