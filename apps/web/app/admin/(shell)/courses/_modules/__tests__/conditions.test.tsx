import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { anItem, itemId, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { CONDITION_COPY as C, noteOn } from '../conditions';
import { draftOf, savedOf, type Draft } from '../draft';
import { ModuleSettings } from '../ModuleSettings';
import { checkOpening, openingValues, type DraftOpening } from '../opening';
import { OpeningLine } from '../OpeningLine';
import { coursePartsOf, PartsContext } from '../parts';

afterEach(cleanup);

const [GUIDE, TEST, REVIEW] = [1, 2, 3].map(itemId) as [string, string, string];
const [BASICS, MORE] = [1, 2].map(moduleId) as [string, string];
type When = NonNullable<NonNullable<DraftOpening>['when']>;
const all = (...conditions: When['conditions']): { when: When } => ({
  when: { match: 'all', conditions },
});

/** Basics: Guide, and a package. More: Review. */
const course = (changes: Partial<Record<string, object>> = {}): Draft =>
  draftOf(
    theModules({
      modules: [
        {
          ...{ id: BASICS, title: 'Basics', ...changes[BASICS] },
          items: [
            anItem(1, 'Guide', changes[GUIDE]),
            anItem(2, 'Test', { content: { kind: 'scorm' }, ...changes[TEST] }),
          ],
        },
        {
          ...{ id: MORE, title: 'More', ...changes[MORE] },
          items: [anItem(3, 'Review', changes[REVIEW])],
        },
      ],
    }),
  );

const choicesIn = (draft: Draft, asking: Parameters<typeof coursePartsOf>[1]) =>
  coursePartsOf(draft, asking).choices.map(({ title }) => title);
const settingsOf = (draft: Draft, at: number) =>
  ({ kind: 'module_settings', key: draft[at]!.key }) as const;

describe('what a module can wait for', () => {
  it('is everything that is not its own', () => {
    const draft = course();
    expect(choicesIn(draft, settingsOf(draft, 1))).toEqual(['Basics', 'Guide', 'Test']);
  });

  it('leaves out what waits for it already, over another one too', () => {
    const draft = course({
      [GUIDE]: { opens: all({ lesson: REVIEW }) },
      [TEST]: { opens: all({ lesson: GUIDE }) },
    });
    expect(choicesIn(draft, settingsOf(draft, 1))).toEqual([]);
  });

  it('leaves out what is hidden', () => {
    const draft = course({ [GUIDE]: { hidden: true } });
    expect(choicesIn(draft, settingsOf(draft, 1))).toEqual(['Basics', 'Test']);
  });
});

describe('what an author chose', () => {
  it.each([
    ['cmi5', undefined, C.passed],
    ['cmi5', { finishIsEnough: true }, C.finished],
    ['scorm', undefined, undefined],
  ])('says for %s with a score what is enough (%o)', (kind, plays, note) => {
    const lesson = { content: { kind }, ...(plays && { package: plays }) };
    const { parts } = coursePartsOf(course({ [TEST]: lesson }), null);
    const test = parts.get(`lesson:${TEST}`);
    expect(noteOn(test, true)).toBe(note);
    expect(noteOn(test, false)).toBeUndefined();
  });

  it('goes beside the day, and is taken away with null', () => {
    const was = { afterDays: 3, ...all({ lesson: GUIDE }, { lesson: TEST, percent: 80 }) };
    const values = openingValues(was);
    expect(checkOpening(values, was)).toEqual({ ok: true, opens: was });
    const none = { ...values, way: 'start' as const, when: { match: 'all' as const, rows: [] } };
    expect(checkOpening(none, was)).toEqual({ ok: true, opens: null });
  });

  it.each(['0', '101', '1.5', 'most'])('is refused with a score of %s', (percent) => {
    const values = openingValues(all({ lesson: TEST, percent: 80 }));
    const rows = values.when.rows.map((row) => ({ ...row, percent }));
    const checked = checkOpening({ ...values, when: { ...values.when, rows } }, null);
    expect(checked).toEqual({ ok: false, error: C.percentWrong });
  });

  it('is not sent for a lesson that was taken out before it was saved', () => {
    const was = course();
    const [basics, more] = course({ [MORE]: { opens: all({ lesson: GUIDE }, { lesson: TEST }) } });
    const without = [{ ...basics!, items: basics!.items.slice(1) }, more!];
    expect(savedOf(without, was)[1]?.opens).toEqual(all({ lesson: TEST }));
    // Once stored it stays, so that the author can see that it asks for nothing.
    expect(savedOf(without, [basics!, more!])[1]?.opens).toEqual(more!.opens);
  });
});

it('is chosen in the settings of a module', async () => {
  const draft = course();
  const onSave = vi.fn();
  renderInTheme(
    <PartsContext.Provider value={coursePartsOf(draft, settingsOf(draft, 1))}>
      <ModuleSettings
        module={draft[1]!}
        onSave={onSave}
        onClose={vi.fn()}
        returnFocus={createRef<HTMLElement>()}
      />
    </PartsContext.Provider>,
  );
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await userEvent.click(screen.getByRole('button', { name: C.add }));
  await save();
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText(C.whatNeeded)).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: `${C.what} 1: ${C.choose}` }));
  await userEvent.click(await screen.findByRole('option', { name: 'Test' }));
  fireEvent.change(await screen.findByLabelText(`${C.percent} 1, %`), { target: { value: '80' } });
  await save();
  expect(onSave).toHaveBeenCalledWith(all({ lesson: TEST, percent: 80 }));
});

describe('the line in the list', () => {
  const said = (opens: DraftOpening, draft = course()) => {
    cleanup();
    const line = <OpeningLine opens={opens} />;
    return renderInTheme(
      <PartsContext.Provider value={coursePartsOf(draft, null)}>{line}</PartsContext.Provider>,
    ).container.textContent;
  };

  it('names what comes first', () => {
    expect(said(all({ lesson: GUIDE }))).toBe('Opens after Guide');
    expect(said(all({ module: BASICS }, { lesson: TEST, percent: 80 }))).toBe(
      'Opens after Basics and 80% in Test',
    );
    expect(said({ afterDays: 3, ...all({ lesson: GUIDE }) })).toBe(
      'Opens 3 days after the start, and after Guide',
    );
  });

  it('says when nothing of it is left', () => {
    expect(said(all({ lesson: itemId(9) }))).toBe(C.letGo);
    expect(said(all({ lesson: GUIDE }), course({ [GUIDE]: { hidden: true } }))).toBe(C.letGo);
    expect(said(all({ lesson: GUIDE, percent: 50 }))).toBe(C.letGo);
  });
});
