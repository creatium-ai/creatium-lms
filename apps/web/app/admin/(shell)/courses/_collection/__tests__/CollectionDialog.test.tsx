import { MAX_ENTRY_FIELDS, type GroupSetChoice, type ShownLessonGroups } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { DraftItem } from '../../_modules/draft';
import { AnswersEntries } from '../AnswersEntries';
import {
  COLLECTION_COPY as C,
  COLLECTION_ERRORS,
  GROUP_LABEL,
  SEEN_LABEL,
  withoutGroupText,
} from '../collection-copy';
import { CollectionDialog } from '../CollectionDialog';
import { GroupSets } from '../GroupSets';

const id = (last: number): string => `6e6e6e6e-0000-4000-8000-${String(last).padStart(12, '0')}`;
const lesson = (count: number): DraftItem => ({
  key: 'i1',
  id: id(99),
  started: true,
  title: 'Plants we know',
  description: null,
  content: {
    kind: 'collection',
    fields: Array.from({ length: count }, (_, index) => ({
      id: id(index + 1),
      label: `Name ${index + 1}`,
      type: 'short_text' as const,
      required: index === 0,
    })),
    seenBy: 'everyone',
    approval: false,
    entriesNeeded: 1,
  },
});

function open(item: DraftItem, answers = true, sets: GroupSetChoice[] = []) {
  const onSave = vi.fn();
  renderInTheme(
    <AnswersEntries value={answers}>
      <GroupSets value={sets}>
        <CollectionDialog
          module={{ key: 'm1', id: null, title: 'Plants', items: [item] }}
          item={item}
          onSave={onSave}
          onClose={vi.fn()}
          returnFocus={{ current: null }}
        />
      </GroupSets>
    </AnswersEntries>,
  );
  return onSave;
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const submit = () => {
  const form = screen.getByRole('dialog').querySelector('form');
  fireEvent.submit(form!);
};

afterEach(cleanup);

const SETS = [
  { id: id(50), name: 'Classes', withoutGroup: 3 },
  { id: id(51), name: 'Sites', withoutGroup: 0 },
];
const inGroups = (groups: ShownLessonGroups): DraftItem => {
  const item = lesson(1);
  return { ...item, content: { ...item.content, groups } as DraftItem['content'] };
};
const choose = (label: string, option: string) => {
  fireEvent.click(screen.getByRole('combobox', { name: label }));
  fireEvent.click(screen.getByRole('option', { name: option }));
};
const contentOf = (onSave: ReturnType<typeof open>) => {
  submit();
  return onSave.mock.calls[0]?.[0].content;
};

describe('the groups of a collection', () => {
  it('are asked about only where the course has a set of them', () => {
    open(lesson(1));
    expect(screen.queryByRole('combobox', { name: C.groups })).toBeNull();
    cleanup();
    open(lesson(1), true, SETS);
    expect(screen.getByRole('combobox', { name: C.groups }).textContent).toContain(C.together);
    expect(screen.queryByRole('combobox', { name: C.whichSet })).toBeNull();
  });

  it('can each do it alone, and it says how many people have none', () => {
    const onSave = open(lesson(1), true, SETS);
    choose(C.groups, GROUP_LABEL.apart);
    expect(screen.getByText(withoutGroupText(3))).toBeTruthy();
    choose(C.whichSet, 'Sites');
    expect(screen.getByText(withoutGroupText(0))).toBeTruthy();
    expect(contentOf(onSave)).toMatchObject({ groups: { mode: 'apart', setId: id(51) } });
  });

  it('give no number to an author who does not see how people are doing', () => {
    open(lesson(1), true, [{ id: id(50), name: 'Classes' }]);
    choose(C.groups, GROUP_LABEL.apart);
    expect(screen.getByText('People without a group see only their own entries.')).toBeTruthy();
  });

  it.each([C.together, GROUP_LABEL.visible])(
    'keep what each added for itself, which it says with %s',
    (option) => {
      const stays = new RegExp(C.staysInGroup);
      open(inGroups({ mode: 'apart', setId: id(50) }), true, SETS);
      expect(screen.queryByText(stays)).toBeNull();
      choose(C.groups, option);
      expect(screen.getByText(stays)).toBeTruthy();
      cleanup();
      open({ ...inGroups({ mode: 'apart', setId: id(50) }), id: null }, true, SETS);
      choose(C.groups, option);
      expect(screen.queryByText(stays)).toBeNull();
    },
  );

  it('say that older entries stay with their old group, once another set is chosen', () => {
    const stays = new RegExp(C.staysInOldGroup);
    open(inGroups({ mode: 'apart', setId: id(50) }), true, SETS);
    expect(screen.queryByText(stays)).toBeNull();
    choose(C.whichSet, 'Sites');
    expect(screen.getByText(stays)).toBeTruthy();
    choose(C.whichSet, 'Classes');
    expect(screen.queryByText(stays)).toBeNull();
    cleanup();
    open(inGroups({ mode: 'visible', setId: id(50) }), true, SETS);
    choose(C.whichSet, 'Sites');
    expect(screen.queryByText(stays)).toBeNull();
  });

  it('can be taken back, so everybody does it together', () => {
    const onSave = open(inGroups({ mode: 'visible', setId: id(50) }), true, SETS);
    choose(C.groups, C.together);
    expect(contentOf(onSave)).not.toHaveProperty('groups');
  });

  it('stay as they are where the sets could not be read, or the set is gone', () => {
    const kept = { mode: 'apart', setId: id(50) } as const;
    expect(contentOf(open(inGroups(kept)))).toMatchObject({ groups: kept });
    cleanup();
    const gone = { mode: 'apart', setId: null } as const;
    const onSave = open(inGroups(gone));
    expect(screen.getByText(C.setGone)).toBeTruthy();
    expect(contentOf(onSave)).toMatchObject({ groups: gone });
  });
});

describe('changing a collection', () => {
  it('tells an author who approves the entries, once they have to be', () => {
    const turnOn = () => fireEvent.click(screen.getByRole('switch', { name: C.approval }));
    open(lesson(1), false);
    expect(screen.queryByText(C.approvedBy)).toBeNull();
    turnOn();
    expect(screen.getByText(C.approvedBy)).toBeTruthy();
    cleanup();
    open(lesson(1));
    turnOn();
    expect(screen.queryByText(C.approvedBy)).toBeNull();
  });

  it('says that old entries stay private, once everyone is to see the new ones', async () => {
    const item = lesson(1);
    const content = { ...item.content, seenBy: 'authors' } as DraftItem['content'];
    open({ ...item, content });
    expect(screen.queryByText(C.staysPrivate)).toBeNull();
    await userEvent.click(screen.getByRole('combobox', { name: C.seenBy }));
    await userEvent.click(screen.getByRole('option', { name: SEEN_LABEL.everyone }));
    expect(screen.getByText(C.staysPrivate)).toBeTruthy();
    cleanup();
    open(item);
    expect(screen.queryByText(C.staysPrivate)).toBeNull();
  });

  it('says that a removed field is hidden, and can bring it back', () => {
    const onSave = open(lesson(2));
    expect(screen.queryByText(C.removedNote)).toBeNull();
    press('Remove field 2');
    expect(screen.getByText(C.removedNote)).toBeTruthy();
    expect(screen.queryByDisplayValue('Name 2')).toBeNull();
    press(`${C.bringBack}: Name 2`);
    expect(screen.getByDisplayValue('Name 2')).toBeTruthy();
    press('Remove field 2');
    submit();
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      content: { fields: [{ id: id(1) }, { id: id(2), hidden: true }] },
    });
  });

  it('keeps one field, and takes no more than a form can have', () => {
    open(lesson(1));
    expect(screen.queryByRole('button', { name: 'Remove field 1' })).toBeNull();
    cleanup();
    open(lesson(MAX_ENTRY_FIELDS));
    expect(screen.queryByRole('button', { name: C.addField })).toBeNull();
    expect(screen.getByText(C.full)).toBeTruthy();
  });

  it('goes to the field that has no name', () => {
    const onSave = open(lesson(2));
    fireEvent.change(screen.getByDisplayValue('Name 2'), { target: { value: ' ' } });
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(COLLECTION_ERRORS.label)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Field 2' }));
  });
});
