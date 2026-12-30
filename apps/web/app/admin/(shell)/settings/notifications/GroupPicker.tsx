import type { NotificationGroup } from '@open-lms/contracts';
import { Button, ConfirmDialog, Dialog, Notice, Select, TextField } from '@open-lms/maker-ui';
import { useEffect, useEffectEvent, useState } from 'react';
import { deleteGroupAction, groupAction, groupsAction } from './audience-actions';
import { SelectionWarning, rejected, type Problem, type Selection } from './SelectionWarning';
import { save } from './copy';
import type { Fields } from './draft';
import { Buttons } from './styles';

interface Props {
  group?: NotificationGroup;
  selection?: Selection;
  close: (saved?: NotificationGroup) => void;
}

function useName({ group, selection, close }: Props) {
  const [name, set] = useState(group?.name ?? '');
  const [error, say] = useState<Problem>('');
  const [busy, lock] = useState(false);
  const people = selection?.people ?? [];
  const change = (remaining: typeof people) => {
    say('');
    selection?.change(remaining);
  };
  async function submit() {
    if (busy || !name.trim()) {
      return;
    }
    say('');
    lock(true);
    const input = group ? name : { name, ids: people.map((p) => p.id) };
    const result = await groupAction(input, group?.id).catch(() => null);
    lock(false);
    if (result?.ok) {
      return close(result.data);
    }
    const message =
      result?.kind === 'conflict'
        ? 'Use a different name. You can save up to 50 groups.'
        : 'Could not save this group. Check the name and people.';
    say(rejected(result, 'body.ids.', people) ?? message);
  }
  return { name, set, error, busy, submit, change };
}
export function NameGroup(props: Props) {
  const { group, close } = props;
  const form = useName(props);
  const actions = (
    <>
      <Button variant="secondary" disabled={form.busy} onClick={() => close()}>
        Cancel
      </Button>
      <Button type="submit" form="group-name" loading={form.busy} disabled={!form.name.trim()}>
        Save
      </Button>
    </>
  );
  return (
    <Dialog
      open
      title={group ? 'Rename group' : save}
      busy={form.busy}
      onClose={() => close()}
      actions={actions}
    >
      <GroupForm {...form} />
    </Dialog>
  );
}
function GroupForm({ name, set, error, busy, submit, change }: ReturnType<typeof useName>) {
  return (
    <form
      id="group-name"
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void submit();
      }}
    >
      <TextField
        label="Group name"
        value={name}
        required
        maxLength={60}
        disabled={busy}
        onChange={(event) => set(event.target.value)}
      />
      <SelectionWarning error={error} change={change} />
    </form>
  );
}

type Selected = Required<Pick<Props, 'group' | 'close'>>;
function useDelete({ group, close }: Selected) {
  const [remove, ask] = useState(false);
  const [busy, lock] = useState(false);
  const [failed, fail] = useState(false);
  async function confirm() {
    lock(true);
    const done = await deleteGroupAction(group.id).catch(() => false);
    lock(false);
    ask(false);
    if (done) {
      return close();
    }
    fail(true);
  }
  return { remove, ask, busy, failed, confirm };
}
function Manage({ group, close }: Selected) {
  const [rename, edit] = useState(false);
  const { remove, ask, busy, failed, confirm } = useDelete({ group, close });
  function renamed(saved?: NotificationGroup) {
    edit(false);
    if (saved) {
      close(saved);
    }
  }
  return (
    <>
      <Buttons>
        <Button type="button" variant="tertiary" onClick={() => edit(true)}>
          Rename group
        </Button>
        <Button type="button" variant="tertiary" onClick={() => ask(true)}>
          Delete group
        </Button>
      </Buttons>
      {failed && (
        <Notice tone="warning" role="alert">
          Could not delete the group.
        </Notice>
      )}
      {rename && <NameGroup group={group} close={renamed} />}
      <ConfirmDialog
        open={remove}
        loading={busy}
        tone="danger"
        title={`Delete ${group.name}?`}
        message="Scheduled messages will still go to active group members."
        confirmLabel="Delete group"
        onClose={() => ask(false)}
        onConfirm={() => void confirm()}
      />
    </>
  );
}

function useGroups(group: NotificationGroup | null, set: Fields['set']) {
  const [items, update] = useState<NotificationGroup[] | null>();
  const loaded = useEffectEvent((rows: NotificationGroup[] | null) => {
    update(rows);
    const current = rows?.find((item) => item.id === group?.id);
    if (rows && current?.name !== group?.name) {
      set({ group: current ?? null });
    }
  });
  useEffect(() => {
    let live = true;
    void groupsAction()
      .catch(() => null)
      .then((rows) => live && loaded(rows));
    return () => {
      live = false;
    };
  }, []);
  return { items, update };
}
export function GroupPicker({ draft, set, disabled }: Fields) {
  const { items, update } = useGroups(draft.group, set);
  if (!items) {
    const status = items === null ? 'Could not load groups.' : 'Loading groups';
    return <span role="status">{status}</span>;
  }
  if (!items.length) {
    return <span>Choose people to save your first group.</span>;
  }
  const selected = items.find((g) => g.id === draft.group?.id);
  function changed(group?: NotificationGroup) {
    update(items?.flatMap((g) => (g.id === selected?.id ? (group ?? []) : g)));
    set({ group: group ?? null });
    if (!group) {
      requestAnimationFrame(() => document.getElementById('send-to')?.focus());
    }
  }
  return (
    <>
      <Select
        label="Group"
        placeholder="Choose a group"
        disabled={disabled}
        options={items.map((g) => ({ value: g.id, label: g.name }))}
        value={selected?.id ?? null}
        onChange={(id) => set({ group: items.find((g) => g.id === id) ?? null })}
      />
      {selected && !disabled && <Manage group={selected} close={changed} />}
    </>
  );
}
