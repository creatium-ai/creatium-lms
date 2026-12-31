import { ChevronLeftIcon, ConfirmDialog, PageHeader } from '@open-lms/maker-ui';
import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import { Back } from '../../../_ui/settings-styles';
import { sendAction } from './actions';
import { errors, heading, path, uncertain, write } from './copy';
import { blank, prepare, type Draft, type Ready } from './draft';
import { SelectionWarning, rejected, type Problem } from './SelectionWarning';
import { People } from './People';
import { Choices, Words, editPeople } from './Fields';
import { Preview } from './Preview';
import * as S from './styles';

export type SendOutcome = 'sent' | 'scheduled' | 'uncertain';
type Prompt = Ready & { retry?: boolean };

interface ComposerProps {
  finish: (outcome?: SendOutcome) => void;
  review: boolean;
  blocked: boolean;
  backLink: RefObject<HTMLAnchorElement | null>;
  children: ReactNode;
}

type Refusal = { kind: string; paths?: string[] };
const renamed = (result: Refusal) =>
  result.kind === 'not_found' && !!result.paths?.includes('body.audience.name');

/** The groups are read again under their new names. The person confirms the one they see then. */
const readAgain = (draft: Draft) => ({ group: null, pendingGroupId: draft.group?.id });

function useDraft(blocked: boolean) {
  const noError = '';
  const [draft, change] = useState(blank);
  const [ready, ask] = useState<Prompt | null>(null);
  const [error, say] = useState<Problem>(noError);
  function set(patch: Partial<Draft>) {
    // Reading the groups again is not an answer to what went wrong.
    if (patch.kind || !('pendingGroupId' in patch)) {
      say(noError);
    }
    change((current) => ({ ...current, ...patch }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (ready || blocked) {
      return;
    }
    const result = prepare(draft);
    if (typeof result === 'string') {
      say(result);
      return;
    }
    say(noError);
    ask(result);
  }
  function refuse(result: Refusal, message: string) {
    say(rejected(result, 'body.audience.ids.', draft.people) ?? message);
    if (renamed(result)) {
      set(readAgain(draft));
    }
  }
  return { draft, set, ready, ask, error, refuse, submit };
}

function failureMessage(result: Refusal) {
  if (renamed(result)) {
    return 'This group has a new name. Check it and send again.';
  }
  return result.kind === 'not_found' && result.paths?.includes('body.audience.members')
    ? 'Nobody in this group is active anymore.'
    : errors[result.kind];
}

function useSend({ finish, review, blocked }: ComposerProps) {
  const { draft, set, ready, ask, error, refuse, submit } = useDraft(blocked);
  const [disabled, lock] = useState(false);
  const sending = useRef(false);
  function confirm() {
    if (!ready || sending.current || blocked) {
      return;
    }
    if (review && !ready.retry) {
      ask({ ...ready, retry: true });
      return;
    }
    void send(ready.body);
  }
  async function send(body: Ready['body']) {
    sending.current = true;
    lock(true);
    const result = await unlessOld(sendAction(body), { kind: 'unavailable' });
    if (result?.kind === 'sent' || result?.kind === 'scheduled') {
      finish(result.kind);
      return;
    }
    sending.current = false;
    lock(false);
    ask(null);
    if (result === null) {
      return;
    }
    const message = failureMessage(result);
    if (!message) {
      finish('uncertain');
    }
    refuse(result, message ?? uncertain);
  }
  const fields = { draft, set, disabled };
  return { fields, error, ready, submit, confirm, dismiss: () => ask(null) };
}

export function Composer(props: ComposerProps) {
  const send = useSend(props);
  const { draft, set } = send.fields;
  const [picking, pick] = useState(false);
  function changePeople(people: Draft['people']) {
    set({ people });
    pick(false);
    requestAnimationFrame(() => document.getElementById(editPeople)?.focus());
  }
  if (picking) {
    return <People initial={draft.people} close={changePeople} />;
  }
  return <Editor {...props} {...send} pick={() => pick(true)} changePeople={changePeople} />;
}

type EditorProps = ComposerProps &
  ReturnType<typeof useSend> & {
    pick: () => void;
    changePeople: (people: Draft['people']) => void;
  };

function Editor(props: EditorProps) {
  const { fields, error, ready, submit, confirm, dismiss, pick } = props;
  const back = <WayBack {...props} disabled={fields.disabled} />;
  const action = ready?.body.sendAt ? 'Schedule' : 'Send';
  return (
    <S.Stack data-writing>
      <PageHeader title={write} breadcrumbs={back} />
      <S.Columns>
        <S.FormCard>
          <form onSubmit={submit}>
            <Words {...fields} />
            <SelectionWarning error={error} change={props.changePeople} />
            <Choices {...fields} pick={pick} disabled={fields.disabled || props.blocked} />
          </form>
        </S.FormCard>
        <Preview draft={fields.draft} />
      </S.Columns>
      {props.children}
      <ConfirmDialog
        key={ready?.retry ? 'retry' : 'send'}
        open={!!ready}
        title={ready?.retry ? `Check the list first. ${action} again?` : ready?.question}
        message={ready?.body.title}
        confirmLabel={action}
        loading={fields.disabled}
        onConfirm={confirm}
        onClose={dismiss}
      />
    </S.Stack>
  );
}

function WayBack({ disabled, finish, backLink }: ComposerProps & { disabled: boolean }) {
  return (
    <Back
      ref={backLink}
      href={path}
      onClick={(event) => {
        event.preventDefault();
        if (!disabled) {
          finish();
        }
      }}
    >
      <ChevronLeftIcon size={18} />
      {heading}
    </Back>
  );
}
