import { describe, expect, it, vi } from 'vitest';
import type { Part } from '../../(shell)/courses/_form/keep-parts';
import { saveSeen, type Change, type Heard, type Seen } from '../save-seen';

interface Values {
  name: string;
  about: string;
}
const PARTS: readonly Part<Values>[] = [
  { label: 'Name', fields: ['name'], say: ({ name }) => name },
  { label: 'About', fields: ['about'], say: ({ about }) => about },
];
const OPENED: Values = { name: 'Sales', about: '' };
const seen: Seen<Values> = { was: OPENED, lost: [] };

/** A save that gets these answers, one after another. */
function answering(...answers: Heard<Values>[]) {
  const send = vi.fn(
    async (_change: Change<Values>): Promise<Heard<Values>> => answers.shift() ?? { kind: 'other' },
  );
  return { parts: PARTS, send, hear: (answer: Heard<Values>) => answer } as const;
}
const sent = ({ send }: ReturnType<typeof answering>) => send.mock.calls.map(([change]) => change);

describe('saveSeen', () => {
  it('sends only what was changed, with what was seen there', async () => {
    const form = answering({ kind: 'other' });
    const saved = await saveSeen({ name: 'Mine', about: '' }, seen, form);
    expect(sent(form)).toEqual([{ name: 'Mine', was: { name: 'Sales' } }]);
    expect(saved.theirs).toBeUndefined();
  });

  it('sends nothing when nothing was changed', async () => {
    const form = answering();
    expect((await saveSeen(OPENED, seen, form)).answer).toBeUndefined();
    expect(form.send).not.toHaveBeenCalled();
  });

  it('keeps what was typed, says what they saved, and takes their other change', async () => {
    const now = { name: 'Theirs', about: 'Theirs too' };
    const form = answering({ kind: 'moved', now }, { kind: 'other' });

    const saved = await saveSeen({ name: 'Mine', about: '' }, seen, form);

    expect(saved.values).toEqual({ name: 'Mine', about: 'Theirs too' });
    expect(saved.theirs).toEqual({
      clashes: [{ label: 'Name', theirs: 'Theirs' }],
      hasOthers: true,
    });
    await saveSeen(saved.values, saved.seen, form);
    expect(sent(form)[1]).toEqual({ name: 'Mine', was: { name: 'Theirs' } });
  });

  it('says so when what they saved cannot be read, and changes nothing on the form', async () => {
    const typed = { name: 'Mine', about: '' };
    const saved = await saveSeen(typed, seen, answering({ kind: 'moved', now: null }));
    expect(saved).toMatchObject({ values: typed, seen, theirs: null });
  });

  it('goes on top of its own save that got no answer, without a question', async () => {
    const lost = await saveSeen({ name: 'First', about: '' }, seen, answering({ kind: 'lost' }));
    const stored = { name: 'First', about: '' };
    const form = answering({ kind: 'moved', now: stored }, { kind: 'other' });

    const saved = await saveSeen({ name: 'Second', about: '' }, lost.seen, form);

    expect(sent(form)).toEqual([
      { name: 'Second', was: { name: 'Sales' } },
      { name: 'Second', was: { name: 'First' } },
    ]);
    expect(saved.theirs).toBeUndefined();
  });

  it('asks when someone else saved after its own save that got no answer', async () => {
    const lost = await saveSeen({ name: 'First', about: '' }, seen, answering({ kind: 'lost' }));
    const form = answering({ kind: 'moved', now: { name: 'Theirs', about: '' } });
    const saved = await saveSeen({ name: 'Second', about: '' }, lost.seen, form);
    expect(saved.theirs?.clashes).toEqual([{ label: 'Name', theirs: 'Theirs' }]);
  });

  it('sends the old value too when a save without an answer may have replaced it', async () => {
    const lost = await saveSeen({ name: 'First', about: '' }, seen, answering({ kind: 'lost' }));
    const form = answering({ kind: 'other' });
    await saveSeen(OPENED, lost.seen, form);
    expect(sent(form)).toEqual([{ name: 'Sales', was: { name: 'Sales' } }]);
  });

  it('leaves out what cannot be changed here', async () => {
    const form = { ...answering(), parts: PARTS.slice(1) };
    expect((await saveSeen({ name: 'Mine', about: '' }, seen, form)).answer).toBeUndefined();
  });
});
