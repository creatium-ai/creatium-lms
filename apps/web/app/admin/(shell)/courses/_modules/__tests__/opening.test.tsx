import { act, cleanup, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { homeOf, type Change } from '../changes';
import { draftOf, savedOf } from '../draft';
import { editOf, reconcile, withChange } from '../edit';
import { ModuleSettings } from '../ModuleSettings';
import { checkOpening, OPENING_COPY as C, openingValues } from '../opening';
import { OpeningLine } from '../OpeningLine';
import { useItemForm } from '../useItemForm';

afterEach(cleanup);

const AT = '2095-01-05T14:00:00.000Z';
const typed = (over: object) => ({ ...openingValues(null), ...over });

describe('what an author types', () => {
  it.each([
    ['0', { afterDays: 0 }],
    [' 7 ', { afterDays: 7 }],
    ['730', { afterDays: 730 }],
  ])('takes %s as a number of days', (days, opens) => {
    expect(checkOpening(typed({ way: 'after', days }), null)).toEqual({ ok: true, opens });
  });

  it.each(['', '731', '-1', '1.5', 'a week'])('refuses "%s"', (days) => {
    expect(checkOpening(typed({ way: 'after', days }), null)).toEqual({
      ok: false,
      error: C.daysWrong,
    });
  });

  it('needs a day, and keeps the same moment when nobody changed it', () => {
    expect(checkOpening(typed({ way: 'day' }), null)).toEqual({ ok: false, error: C.dayNeeded });
    const was = { at: '2095-01-05T14:00:42.000Z' };
    expect(checkOpening(openingValues(was), was)).toEqual({ ok: true, opens: was });
    const { local } = openingValues({ at: AT });
    expect(checkOpening(typed({ way: 'day', local }), null)).toEqual({
      ok: true,
      opens: { at: AT },
    });
  });

  it.each(['0202-01-05T09:00', '3000-06-05T09:00'])('takes no day in a year like %s', (local) => {
    expect(checkOpening(typed({ way: 'day', local }), null)).toEqual({
      ok: false,
      error: C.dayWrong,
    });
  });

  it('says that a day was taken away only when there was one', () => {
    expect(checkOpening(typed({}), { afterDays: 3 })).toEqual({ ok: true, opens: null });
    expect(checkOpening(typed({}), undefined)).toEqual({ ok: true, opens: undefined });
  });
});

describe('two authors', () => {
  const [guide, review] = [anItem(1, 'Guide'), anItem(2, 'Review')];
  const module = { id: moduleId(1), title: 'Basics', items: [guide, review] };
  const start = theModules({ modules: [module] });
  const home = { key: module.id, title: module.title };
  const itemOpens = (opens: { afterDays: number } | null): Change => ({
    ...{ do: 'change_item', home },
    item: { key: guide.id, ...guide, opens },
  });
  const moduleOpens = (opens: { afterDays: number } | null): Change => ({
    ...{ do: 'open_module', key: module.id, opens },
  });
  const edited = (...changes: Change[]) => changes.reduce(withChange, editOf(start));
  const after = (mine: ReturnType<typeof edited>, theirs: object) =>
    reconcile(mine, {
      ...start,
      revision: start.revision + 1,
      modules: [{ ...module, ...theirs }],
    }).edit.draft[0];

  it('keep each what they changed', () => {
    const now = after(edited(moduleOpens({ afterDays: 3 }), itemOpens({ afterDays: 7 })), {
      title: 'Intro',
    });
    expect(now).toMatchObject({ title: 'Intro', opens: { afterDays: 3 } });
    expect(now?.items[0]?.opens).toEqual({ afterDays: 7 });
  });

  it('lose no day to somebody who only changed a name', () => {
    const item = { key: guide.id, ...guide, title: 'New guide' };
    const mine = edited({ do: 'change_item', home, item });
    const theirs = { opens: { afterDays: 3 }, items: [{ ...guide, opens: { at: AT } }, review] };
    const now = after(mine, theirs);
    expect(now?.opens).toEqual({ afterDays: 3 });
    expect(now?.items[0]).toMatchObject({ title: 'New guide', opens: { at: AT } });
  });

  it.each(['change_item', 'add_item'] as const)(
    'stay on a module that somebody else removed, made again for %s',
    (did) => {
      const mine = edited(moduleOpens({ afterDays: 3 }));
      const change = {
        change_item: { key: guide.id, ...guide, title: 'New guide' },
        add_item: { key: 'new', ...anItem(3, 'Extra'), id: null },
      }[did];
      const again: Change = { do: did, home: homeOf(mine.draft[0]!), item: change };
      const { draft } = reconcile(withChange(mine, again), {
        ...start,
        revision: start.revision + 1,
        modules: [],
      }).edit;
      expect(draft).toMatchObject([{ id: null, title: 'Basics', opens: { afterDays: 3 } }]);
      expect(savedOf(draft, [])).toMatchObject([{ opens: { afterDays: 3 } }]);
    },
  );

  it('send nothing of days that were never there, and null for one taken away', () => {
    const was = draftOf(start);
    expect(JSON.stringify(savedOf(was, was))).not.toContain('opens');
    const { draft } = edited(moduleOpens({ afterDays: 3 }));
    expect(savedOf(draft, was)[0]).toMatchObject({ opens: { afterDays: 3 } });
    const { draft: none } = edited(moduleOpens({ afterDays: 3 }), moduleOpens(null));
    expect(savedOf(none, draft)[0]).toMatchObject({ opens: null });
  });
});

describe('the settings of a module', () => {
  it('save when it opens, and say what is wrong at the field', async () => {
    const onSave = vi.fn();
    const [module] = draftOf(theModules());
    renderInTheme(
      <ModuleSettings
        module={module!}
        onSave={onSave}
        onClose={vi.fn()}
        returnFocus={createRef<HTMLElement>()}
      />,
    );
    await userEvent.click(screen.getByRole('combobox', { name: C.label }));
    await userEvent.click(await screen.findByRole('option', { name: 'Some days after the start' }));
    const days = await screen.findByLabelText(C.days);
    fireEvent.change(days, { target: { value: '731' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(C.daysWrong)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(days));
    fireEvent.change(days, { target: { value: '14' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ afterDays: 14 });
  });
});

it('takes back what was wrong with the day once another one is typed', () => {
  const [module] = draftOf(theModules());
  const { result } = renderHook(() => useItemForm({ item: module!.items[0]!, onSave: vi.fn() }));
  act(() => result.current.set({ opens: typed({ way: 'day' }) }));
  act(() => result.current.submit());
  expect(result.current.errors.opens).toBe(C.dayNeeded);
  act(() => result.current.set({ title: 'Another name' }));
  expect(result.current.errors.opens).toBe(C.dayNeeded);
  act(() => result.current.set({ opens: typed({ way: 'day', local: '2095-01-05T09:00' }) }));
  expect(result.current.errors.opens).toBeUndefined();
});

it('writes the day in the list, and nothing once it has come', () => {
  const said = (opens: Parameters<typeof OpeningLine>[0]['opens']) => {
    cleanup();
    return renderInTheme(<OpeningLine opens={opens} />).container.textContent;
  };
  expect(said({ afterDays: 1 })).toBe('Opens 1 day after the start');
  expect(said({ at: AT })).toBe('Opens 5 Jan 2095');
  expect(said({ at: '2020-01-05T14:00:00.000Z' })).toBe('');
  expect(said(null)).toBe('');
});
