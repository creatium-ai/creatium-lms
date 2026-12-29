'use client';

import { GroupPath } from '@open-lms/contracts';
import { ConfirmDialog, SectionCard, TextField } from '@open-lms/maker-ui';
import { useRef, useState, type FormEvent, type JSX } from 'react';
import { SavedByOthers } from '../../../../_form/SavedByOthers';
import type { Heard } from '../../../../_form/save-seen';
import { useSeen } from '../../../../_form/useSeen';
import { TouchButton } from '../../../../_ui/TouchButton';
import type { Part } from '../../../courses/_form/keep-parts';
import * as S from '../../_person/styles';
import { useFocusBack } from '../../_person/useFocusBack';
import { changeGroupAction } from '../_actions/actions';
import type { EditResult } from '../_actions/change';
import { ChangeMessage, problemMessage } from './ChangeMessage';
import { busyElsewhere, type GroupChanges } from './useGroupChanges';

type Link = { directoryPath: string | null };
interface Props {
  id: string;
  path: string | null;
  changes: GroupChanges;
}
type FormProps = Props & { close: () => void };

const LABEL = 'Directory group path';
const PARTS: Part<Link>[] = [
  { label: LABEL, fields: ['directoryPath'], say: ({ directoryPath }) => directoryPath ?? 'none' },
];
const INVALID =
  'Enter the full path, starting with / and a name after each /. Use up to 512 characters.';

function heard(result: EditResult | null): Heard<Link> {
  if (result?.kind === 'moved') {
    const directoryPath = result.group?.directoryPath;
    return { kind: 'moved', now: directoryPath === undefined ? null : { directoryPath } };
  }
  const lost = result?.kind === 'refused' && result.reason === 'unreachable';
  return { kind: lost ? 'lost' : 'other' };
}

function useDirectoryLink({ id, path, changes, close }: FormProps) {
  const { save, theirs, changeOf } = useSeen<Link>({ directoryPath: path });
  const [asked, ask] = useState<Link>();
  const [value, setValue] = useState(path ?? '');
  const [error, showError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const send = async (link: Link) => {
    const { answer } = await save(link, {
      parts: PARTS,
      send: (edit) => changes.run('directory', () => changeGroupAction(id, edit)),
      hear: heard,
    });
    ask(undefined);
    if (answer?.kind === 'saved') {
      const text =
        link.directoryPath === null ? 'Directory group unlinked.' : 'Directory link saved.';
      changes.say({ place: 'directory', tone: 'done', text });
      close();
    } else if (answer?.kind === 'refused') {
      changes.say(problemMessage('directory', answer));
    } else if (answer?.kind === 'invalid') {
      showError(INVALID);
    } else if (answer === undefined) {
      close();
    }
  };
  return { input, value, setValue, error, showError, theirs, asked, ask, send, changeOf };
}

type LinkForm = ReturnType<typeof useDirectoryLink>;

function submitLink(form: LinkForm, changes: GroupChanges) {
  const { value, input, showError, changeOf, ask, send } = form;
  return (event: FormEvent) => {
    event.preventDefault();
    if (changes.pending !== null) {
      return;
    }
    changes.say(null);
    if (!GroupPath.safeParse(value).success) {
      showError(INVALID);
      input.current?.focus();
      return;
    }
    showError(undefined);
    const link = { directoryPath: value };
    if (changeOf(link, PARTS)?.was.directoryPath) {
      ask(link);
    } else {
      void send(link);
    }
  };
}

function ConfirmChange({ form, busy }: { form: LinkForm; busy: boolean }) {
  const unlink = form.asked?.directoryPath === null;
  return (
    <ConfirmDialog
      open={form.asked !== undefined}
      title={unlink ? 'Unlink this directory group?' : 'Replace this directory link?'}
      tone="danger"
      message="People who belong only through this link leave the group now. They lose courses they get only through this group. Their progress and courses assigned by hand stay."
      confirmLabel={unlink ? 'Unlink' : 'Replace link'}
      loading={busy}
      onClose={() => form.ask(undefined)}
      onConfirm={() => form.asked && void form.send(form.asked)}
    />
  );
}

function DirectoryField({ form, busy }: { form: LinkForm; busy: boolean }): JSX.Element {
  return (
    <TextField
      ref={form.input}
      autoFocus
      label={LABEL}
      hint="Use the exact Keycloak path, including capital letters. For example, /Sales/West."
      value={form.value}
      onChange={(event) => form.setValue(event.target.value)}
      error={form.error}
      autoComplete="off"
      autoCapitalize="none"
      spellCheck={false}
      disabled={busy}
    />
  );
}

function DirectoryForm(props: FormProps): JSX.Element {
  const { changes, close, path } = props;
  const form = useDirectoryLink(props);
  const busy = changes.pending === 'directory';
  const blocked = busyElsewhere(changes, 'directory');
  return (
    <S.Form onSubmit={submitLink(form, changes)} noValidate aria-label="Directory group">
      <S.Small>
        People in the directory group join this group when they sign in, and get its courses and
        learning paths. They leave it when they leave the directory group. People added by hand or
        through SCIM stay.
      </S.Small>
      <DirectoryField form={form} busy={busy} />
      <SavedByOthers what="directory link" theirs={form.theirs} />
      <ChangeMessage changes={changes} place="directory" />
      <S.Buttons>
        <TouchButton type="submit" disabled={blocked} loading={busy} busyLabel="Saving">
          Save link
        </TouchButton>
        <TouchButton variant="secondary" disabled={busy} onClick={close}>
          Cancel
        </TouchButton>
        {path !== null ? (
          <S.QuietButton
            variant="tertiary"
            disabled={busy || blocked}
            onClick={() => form.ask({ directoryPath: null })}
          >
            Unlink
          </S.QuietButton>
        ) : null}
      </S.Buttons>
      <ConfirmChange form={form} busy={busy} />
    </S.Form>
  );
}

export function DirectorySection(props: Props): JSX.Element {
  const { changes, path } = props;
  const [open, setOpen] = useState(false);
  const button = useFocusBack(open);
  const start = () => {
    changes.say(null);
    setOpen(true);
  };
  const label = path === null ? 'Link directory group' : 'Edit directory link';
  if (open) {
    return (
      <section data-open>
        <SectionCard title={label}>
          <DirectoryForm {...props} close={() => setOpen(false)} />
        </SectionCard>
      </section>
    );
  }
  return (
    <section>
      <S.QuietButton
        ref={button}
        variant="tertiary"
        disabled={changes.pending !== null}
        onClick={start}
      >
        {label}
      </S.QuietButton>
      <ChangeMessage changes={changes} place="directory" />
    </section>
  );
}
