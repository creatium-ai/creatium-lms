import { MAX_ENTRY_FIELDS } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { DraftItem } from '../../_modules/draft';
import { AnswersEntries } from '../AnswersEntries';
import { COLLECTION_COPY as C, COLLECTION_ERRORS, SEEN_LABEL } from '../collection-copy';
import { CollectionDialog } from '../CollectionDialog';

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

function open(item: DraftItem, answers = true) {
  const onSave = vi.fn();
  renderInTheme(
    <AnswersEntries value={answers}>
      <CollectionDialog
        module={{ key: 'm1', id: null, title: 'Plants', items: [item] }}
        item={item}
        onSave={onSave}
        onClose={vi.fn()}
        returnFocus={{ current: null }}
      />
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
