import type { NotificationGroup } from '@open-lms/contracts';
import { Button, ConfirmDialog, Dialog, Notice, Select, TextField } from '@open-lms/maker-ui';
import { useState } from 'react';
import { deleteGroupAction, groupAction } from './audience-actions';
import { SelectionWarning, rejected, type Problem, type Selection } from './SelectionWarning';
import { save } from './copy';
import type { Fields } from './draft';
import { Buttons } from './styles';
import { useGroups } from './useGroups';

interface Props {
  group?: NotificationGroup;
  selection?: Selection;
  close: (saved?: NotificationGroup) => void;
}

const noError = '';
function useName({ group, selection, close }: Props) {
  const [name, set] = useState(group?.name ?? '');
  const [error, say] = useState<Problem>(noError);
  const [busy, lock] = useState(false);
  const people = selection?.people ?? [];
  const change = (remaining: typeof people) => {
    say(noError);
    selection?.change(remaining);
  };
  async function submit() {
    if (busy || !name.trim()) {
      return;
    }
    say(noError);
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
      <SelectionWarning error={error} change={change} purpose="group" />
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

export function GroupPicker(fields: Fields) {
  const { draft, set, disabled } = fields;
  const { items, retry, changed } = useGroups(fields);
  if (items === null) {
    return (
      <Buttons>
        <span role="status">Could not load groups.</span>
        <Button variant="secondary" disabled={disabled} onClick={retry}>
          Try again
        </Button>
      </Buttons>
    );
  }
  if (!items) {
    return <span role="status">Loading groups</span>;
  }
  if (!items.length) {
    return <span>Choose people to save your first group.</span>;
  }
  const selected = draft.group;
  return (
    <>
      <Select
        label="Group"
        placeholder="Choose a group"
        // Its names are being read again: a choice made now would be replaced.
        disabled={disabled || !!draft.pendingGroupId}
        options={items.map((g) => ({ value: g.id, label: g.name }))}
        value={selected?.id ?? null}
        onChange={(id) => set({ group: items.find((g) => g.id === id) ?? null })}
      />
      {selected && !disabled && <Manage group={selected} close={changed} />}
    </>
  );
}
