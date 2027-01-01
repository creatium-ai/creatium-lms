'use client';

import { ConfirmDialog, Menu, type MenuItemEntry } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { COMMUNITY_PATH } from '../_ui/routes';
import { type Change, change } from './actions';
import styles from './community.module.css';
import { RemoveDialog, useAsking } from './RemoveDialog';
import { useChange } from './useChange';
import { nameOf } from './words';
import type { WrittenProps } from './Written';

interface MenuProps extends WrittenProps {
  onEdit: () => void;
}

interface Choices extends MenuProps {
  onRemove: () => void;
  onReport: () => void;
  press: (name: Change, done: string) => void;
}

/** What only a post has: a place at the top, and an end to its replies. */
function runItems({ item: { post }, press }: Choices): MenuItemEntry[] {
  if (post === undefined) {
    return [];
  }
  const pin: MenuItemEntry = post.pinned
    ? { id: 'unpin', label: 'Unpin', onSelect: () => press('unpin', 'Unpinned.') }
    : { id: 'pin', label: 'Pin to the top', onSelect: () => press('pin', 'Pinned.') };
  const close: MenuItemEntry = post.closed
    ? { id: 'open', label: 'Allow replies', onSelect: () => press('open', 'Open for replies.') }
    : { id: 'close', label: 'Close for replies', onSelect: () => press('close', 'Closed.') };
  return [pin, close];
}

/** The writer changes and deletes. Whoever runs the space removes. Everybody else reports. */
function itemsOf(choices: Choices): MenuItemEntry[] {
  const { item, moderates, onEdit, onRemove, onReport } = choices;
  const run = moderates ? runItems(choices) : [];
  if (item.mine) {
    const edit: MenuItemEntry = { id: 'edit', label: 'Edit', onSelect: onEdit };
    return [edit, ...run, { id: 'delete', label: 'Delete', danger: true, onSelect: onRemove }];
  }
  return moderates
    ? [...run, { id: 'remove', label: 'Remove', danger: true, onSelect: onRemove }]
    : [{ id: 'report', label: 'Report', onSelect: onReport }];
}

function useChoices(props: MenuProps) {
  const { item } = props;
  const { busy, error, said, run } = useChange();
  const [remove, report] = [useAsking(), useAsking()];
  const isReply = item.post === undefined;
  const press = (name: Change, done: string) => void run(() => change(name, item.id), { done });
  const takeAway = async () => {
    const to = isReply ? undefined : COMMUNITY_PATH;
    await run(() => change(item.mine ? 'delete' : 'remove', item.id), { to });
    remove.close();
  };
  const tell = async () => {
    await run(() => change('report', item.id), { done: 'Reported. An admin will look at it.' });
    report.close();
  };
  const choices = { ...props, press, onRemove: remove.ask, onReport: report.ask };
  return { busy, error, said, remove, report, isReply, takeAway, tell, items: itemsOf(choices) };
}

export function WrittenMenu(props: MenuProps): JSX.Element {
  const { item } = props;
  const { busy, error, said, remove, report, isReply, takeAway, tell, items } = useChoices(props);
  return (
    <div className={styles.menu}>
      <p role="status">{said}</p>
      {error === null ? null : <p role="alert">{error}</p>}
      <Menu
        label={item.mine ? 'Actions for what you wrote' : `Actions for ${nameOf(item.author)}`}
        items={items}
        disabled={busy}
      />
      <RemoveDialog
        open={remove.asked}
        isReply={isReply}
        mine={item.mine}
        busy={busy}
        onConfirm={() => void takeAway()}
        onClose={remove.close}
      />
      <ConfirmDialog
        open={report.asked}
        title={`Report this ${isReply ? 'reply' : 'post'}?`}
        message="An admin will see it and can remove it. The person who wrote it is not told."
        confirmLabel="Report"
        loading={busy}
        onConfirm={() => void tell()}
        onClose={report.close}
      />
    </div>
  );
}
