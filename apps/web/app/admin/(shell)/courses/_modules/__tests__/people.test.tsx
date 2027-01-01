import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShownOpensFor } from '@open-lms/contracts';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { draftOf, savedOf } from '../draft';
import { KeptOpening, openingValues, checkOpening, type DraftOpening } from '../opening';
import { openingAgain } from '../merge-marks';
import { ModuleSettings } from '../ModuleSettings';
import { OpeningLine } from '../OpeningLine';
import { coursePartsOf, PartsContext } from '../parts';
import { PEOPLE_COPY as C } from '../people';
import { peopleChoicesAction } from '../people-action';

vi.mock('../people-action', () => ({ peopleChoicesAction: vi.fn() }));

const [GROUP, FIELD, BERLIN, NUMBER] = [1, 2, 3, 4].map(moduleId) as [
  string,
  string,
  string,
  string,
];
const CHOICES = {
  groups: [{ id: GROUP, name: 'Night shift' }],
  fields: [
    { id: FIELD, name: 'Workplace', options: [{ id: BERLIN, name: 'Berlin' }] },
    { id: NUMBER, name: 'Badge' },
  ],
};
beforeEach(() => void vi.mocked(peopleChoicesAction).mockResolvedValue(CHOICES));
afterEach(cleanup);

const isFor = (
  match: ShownOpensFor['match'],
  ...conditions: ShownOpensFor['conditions']
): { people: ShownOpensFor } => ({ people: { match, conditions } });
const NIGHT = { group: GROUP, name: 'Night shift' };
const IN_BERLIN = { field: FIELD, is: BERLIN, name: 'Workplace', answer: 'Berlin' };
const HIDDEN = { people: { match: 'all' as const, conditions: [], hidden: true } };

/** One module with one lesson, and this on the lesson. */
const course = (opensFor?: ShownOpensFor) =>
  draftOf(
    theModules({
      modules: [{ id: moduleId(1), title: 'Basics', items: [anItem(1, 'Guide', { opensFor })] }],
    }),
  );
const withOpening = (opens: DraftOpening) =>
  course().map((module) => ({
    ...module,
    items: module.items.map((item) => ({ ...item, opens })),
  }));

describe('what is sent', () => {
  const sent = (now: DraftOpening, was?: ShownOpensFor) =>
    savedOf(withOpening(now), course(was))[0]?.items[0];

  it('is the rule without its names, apart from the date', () => {
    const item = sent({ afterDays: 3, ...isFor('any', NIGHT, IN_BERLIN) });
    expect(item).toMatchObject({
      opens: { afterDays: 3 },
      opensFor: { match: 'any', conditions: [{ group: GROUP }, { field: FIELD, is: BERLIN }] },
    });
    expect(JSON.stringify(item)).not.toContain('Night shift');
  });

  it('is nothing for a rule that stays, whatever its group is called now', () => {
    const was = isFor('all', NIGHT).people;
    const renamed = isFor('all', { ...NIGHT, name: 'Evening shift' });
    expect(sent(renamed, was)).not.toHaveProperty('opensFor');
    expect(sent(HIDDEN, HIDDEN.people)).not.toHaveProperty('opensFor');
  });

  it('is null when it is taken away', () => {
    expect(sent(null, isFor('all', NIGHT).people)).toMatchObject({ opensFor: null });
  });
});

describe('what an author types', () => {
  it('is kept as it is when nothing changes, also beside a date', () => {
    for (const was of [isFor('any', NIGHT, IN_BERLIN), { afterDays: 2, ...HIDDEN }]) {
      expect(checkOpening(openingValues(was), was)).toEqual({ ok: true, opens: was });
      expect(KeptOpening.parse(was)).toEqual(was);
    }
  });
});

describe('two authors', () => {
  const was = { afterDays: 1, ...isFor('all', NIGHT) };
  it('keep the day of the one and the people of the other', () => {
    const mine = { ...was, afterDays: 5 };
    const theirs = { afterDays: 1, ...isFor('all', IN_BERLIN) };
    expect(openingAgain(mine, was, theirs)).toEqual({ afterDays: 5, ...isFor('all', IN_BERLIN) });
    expect(openingAgain(theirs, was, mine)).toEqual({ afterDays: 5, ...isFor('all', IN_BERLIN) });
  });
});

describe('the line in the list', () => {
  const said = (opens: DraftOpening) => {
    cleanup();
    return renderInTheme(<OpeningLine opens={opens} />).container.textContent;
  };

  it('names the groups and fields', () => {
    expect(said(isFor('all', NIGHT))).toBe('Opens for Night shift');
    expect(said(isFor('any', NIGHT, IN_BERLIN))).toBe('Opens for Night shift or Workplace: Berlin');
    expect(said({ afterDays: 3, ...isFor('all', NIGHT) })).toBe(
      'Opens 3 days after the start \u00b7 for Night shift',
    );
  });

  it('says that there is one that its reader cannot see, and when nothing of it is left', () => {
    expect(said(HIDDEN)).toBe('Opens for some people');
    expect(said(isFor('all', { group: GROUP, name: null }))).toBe(C.letGo);
    expect(said(isFor('all', { ...IN_BERLIN, answer: null }))).toBe(C.letGo);
  });
});

describe('a course in which everything else is for some people', () => {
  const rest = (...lessons: object[]) => {
    const items = lessons.map((lesson, at) => anItem(at + 1, `Part ${at}`, lesson));
    const draft = draftOf(theModules({ modules: [{ id: moduleId(1), title: 'Basics', items }] }));
    const key = draft[0]!.items[0]!.key;
    return coursePartsOf(draft, { kind: 'change', key }).restIsForSome;
  };

  it('is one without another required lesson for everyone', () => {
    const night = { opensFor: isFor('all', NIGHT).people };
    const gone = { opensFor: isFor('all', { group: GROUP, name: null }).people };
    expect(rest({})).toBe(true);
    expect(rest({}, night, { optional: true }, { hidden: true })).toBe(true);
    expect(rest({}, night, {})).toBe(false);
    // For everyone again, as its group was removed.
    expect(rest({}, gone)).toBe(false);
  });
});

describe('the settings of a module', () => {
  const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
  const pick = async (name: string) => userEvent.click(await screen.findByRole('option', { name }));
  function open(opens?: DraftOpening) {
    const onSave = vi.fn();
    renderInTheme(
      <ModuleSettings
        module={{ ...course()[0]!, opens }}
        onSave={onSave}
        onClose={vi.fn()}
        returnFocus={createRef<HTMLElement>()}
      />,
    );
    return onSave;
  }

  it('ask for nothing until somebody adds a group or a field', () => {
    open();
    expect(peopleChoicesAction).not.toHaveBeenCalled();
    expect(screen.queryByText(C.others)).toBeNull();
  });

  it('say that the list of groups is not all of them', async () => {
    vi.mocked(peopleChoicesAction).mockResolvedValueOnce({ ...CHOICES, hasMore: true });
    renderInTheme(
      <ModuleSettings
        module={course()[0]!}
        onSave={vi.fn()}
        onClose={vi.fn()}
        returnFocus={createRef<HTMLElement>()}
      />,
    );
    await click(C.add);
    expect(await screen.findByText(/^Only the first 2,000 groups are in this list/)).toBeTruthy();
  });

  it.each([true, false])('warn when nobody else has a lesson to do: %s', async (restIsForSome) => {
    renderInTheme(
      <PartsContext.Provider value={{ parts: new Map(), choices: [], restIsForSome }}>
        <ModuleSettings
          module={course()[0]!}
          onSave={vi.fn()}
          onClose={vi.fn()}
          returnFocus={createRef<HTMLElement>()}
        />
      </PartsContext.Provider>,
    );
    expect(screen.queryByText(C.leftOut)).toBeNull();
    await click(C.add);
    expect(screen.queryByText(C.leftOut) !== null).toBe(restIsForSome);
  });

  it('take a group, and a field with one of its choices', async () => {
    const onSave = open();
    await click(C.add);
    await click('Save');
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(C.whoNeeded)).toBeTruthy();
    await click(`${C.who} 1: ${C.choose}`);
    await pick('Night shift');
    await click(C.addMore);
    await click(`${C.who} 2: ${C.choose}`);
    await pick('Workplace');
    await click('Save');
    expect(screen.getByText(C.answerNeeded)).toBeTruthy();
    await click(`${C.answer} 2: ${C.choose}`);
    await pick('Berlin');
    await click('Save');
    expect(onSave).toHaveBeenCalledWith(isFor('all', NIGHT, IN_BERLIN));
  });

  it('take text for a field without a list', async () => {
    const onSave = open();
    await click(C.add);
    await click(`${C.who} 1: ${C.choose}`);
    await pick('Badge');
    await userEvent.type(screen.getByRole('textbox', { name: `${C.answer} 1` }), ' A7 ');
    await click('Save');
    const [[saved]] = onSave.mock.calls as [[DraftOpening]];
    expect(saved?.people?.conditions).toMatchObject([{ field: NUMBER, is: 'A7', name: 'Badge' }]);
  });

  it('only say that there is a rule to who cannot see it', () => {
    open(HIDDEN);
    expect(screen.getByText(C.locked)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.add })).toBeNull();
  });

  it('say so when the groups could not be loaded, and try again', async () => {
    vi.mocked(peopleChoicesAction).mockResolvedValueOnce(null);
    open(isFor('all', NIGHT));
    expect(await screen.findByText(C.lost)).toBeTruthy();
    await click(C.again);
    expect(await screen.findByText(C.others)).toBeTruthy();
  });
});
