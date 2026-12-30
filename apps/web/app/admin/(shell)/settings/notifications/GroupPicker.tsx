import type { NotificationGroup } from '@open-lms/contracts';
import { Button, ConfirmDialog, Dialog, Notice, Select, TextField } from '@open-lms/maker-ui';
import { useEffect, useState } from 'react';
import { deleteGroupAction, groupAction, groupsAction } from './audience-actions';
import { save } from './copy';
import type { Fields } from './draft';
import { Buttons } from './styles';

interface Props {
  group?: NotificationGroup;
  ids?: string[];
  close: (saved?: NotificationGroup) => void;
}

function useName({ group, ids, close }: Props) {
  const [name, set] = useState(group?.name ?? '');
  const [error, say] = useState('');
  const [busy, lock] = useState(false);
  async function submit() {
    if (busy || !name.trim()) {
      return;
    }
    lock(true);
    const result = await groupAction(ids ? { ids, name } : name, group?.id).catch(() => null);
    lock(false);
    if (result?.ok) {
      return close(result.data);
    }
    say(
      result?.kind === 'conflict'
        ? 'Use a different name. You can save up to 50 groups.'
        : 'Could not save this group. Check the name and people.',
    );
  }
  return { name, set, error, busy, submit };
}
export function NameGroup(props: Props) {
  const { group, close } = props;
  const { name, set, error, busy, submit } = useName(props);
  const actions = (
    <>
      <Button variant="secondary" disabled={busy} onClick={() => close()}>
        Cancel
      </Button>
      <Button type="submit" form="group-name" loading={busy} disabled={!name.trim()}>
        Save
      </Button>
    </>
  );
  return (
    <Dialog
      open
      title={group ? 'Rename group' : save}
      busy={busy}
      onClose={() => close()}
      actions={actions}
    >
      <GroupForm {...{ name, set, error, busy, submit }} />
    </Dialog>
  );
}
function GroupForm({ name, set, error, busy, submit }: ReturnType<typeof useName>) {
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
      {error && (
        <Notice role="alert" tone="warning">
          {error}
        </Notice>
      )}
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
      close();
    } else {
      fail(true);
    }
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
        confirmLabel="Delete group"
        onClose={() => ask(false)}
        onConfirm={() => void confirm()}
      />
    </>
  );
}

function useGroups() {
  const [items, update] = useState<NotificationGroup[] | null>();
  useEffect(() => {
    let live = true;
    void groupsAction()
      .catch(() => null)
      .then((rows) => {
        if (live) {
          update(rows);
        }
      });
    return () => {
      live = false;
    };
  }, []);
  return { items, update };
}
export function GroupPicker({ draft, set, disabled }: Fields) {
  const { items, update } = useGroups();
  if (!items) {
    return (
      <span role="status">{items === null ? 'Could not load groups.' : 'Loading groups'}</span>
    );
  }
  if (!items.length) {
    return <span>Choose people to save your first group.</span>;
  }
  const selected = items.find((g) => g.id === draft.group?.id);
  function changed(group?: NotificationGroup) {
    const replacement = group ? [group] : [];
    update(items?.flatMap((g) => (g.id === selected?.id ? replacement : [g])));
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
