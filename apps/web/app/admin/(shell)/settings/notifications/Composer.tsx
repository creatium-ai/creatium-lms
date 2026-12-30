import { ChevronLeftIcon, ConfirmDialog, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRef, useState, type FormEvent } from 'react';
import { Back } from '../../../_ui/settings-styles';
import { sendAction } from './actions';
import { errors, heading, path, uncertain, write } from './copy';
import { blank, prepare, type Draft, type Ready } from './draft';
import { People } from './People';
import { Choices, Words, editPeople } from './Fields';
import { Preview } from './Preview';
import * as S from './styles';

export type SendOutcome = 'sent' | 'scheduled' | 'uncertain';
type Close = (outcome?: SendOutcome) => void;

function useDraft() {
  const [draft, change] = useState(blank);
  const [ready, ask] = useState<Ready | null>(null);
  const [error, say] = useState('');
  function set(patch: Partial<Draft>) {
    say('');
    change((current) => ({ ...current, ...patch }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (ready) {
      return;
    }
    const result = prepare(draft);
    if (typeof result === 'string') {
      say(result);
      return;
    }
    say('');
    ask(result);
  }
  return { draft, set, ready, ask, error, say, submit };
}

function useSend(close: Close) {
  const { draft, set, ready, ask, error, say, submit } = useDraft();
  const [disabled, lock] = useState(false);
  const sending = useRef(false);
  const checkList = useRef(false);
  async function confirm() {
    if (!ready || sending.current) {
      return;
    }
    sending.current = true;
    lock(true);
    const result = await sendAction(ready.body).catch(() => null);
    if (result?.kind === 'sent' || result?.kind === 'scheduled') {
      close(result.kind);
      return;
    }
    sending.current = false;
    lock(false);
    ask(null);
    const message = result && errors[result.kind];
    checkList.current ||= !message;
    say(message ?? uncertain);
  }
  return {
    fields: { draft, set, disabled },
    error,
    ready,
    submit,
    confirm,
    back: () => close(checkList.current ? 'uncertain' : undefined),
    dismiss: () => ask(null),
  };
}

export function Composer({ close }: { close: Close }) {
  const { fields, error, ready, submit, confirm, dismiss, back } = useSend(close);
  const [picking, pick] = useState(false);
  if (picking) {
    return (
      <People
        initial={fields.draft.people}
        close={(ids) => {
          if (ids) {
            fields.set({ people: ids });
          }
          pick(false);
          requestAnimationFrame(() => document.getElementById(editPeople)?.focus());
        }}
      />
    );
  }
  return (
    <Editor {...{ fields, error, ready, submit, confirm, dismiss, back }} pick={() => pick(true)} />
  );
}
function Editor({
  fields,
  error,
  ready,
  submit,
  confirm,
  dismiss,
  back,
  pick,
}: ReturnType<typeof useSend> & { pick: () => void }) {
  return (
    <S.Stack data-writing>
      <PageHeader title={write} breadcrumbs={<WayBack disabled={fields.disabled} close={back} />} />
      <S.Columns>
        <S.FormCard>
          <form onSubmit={submit}>
            <Words {...fields} />
            {error && (
              <Notice tone="warning" role="alert">
                {error}
              </Notice>
            )}
            <Choices {...fields} pick={pick} />
          </form>
        </S.FormCard>
        <Preview draft={fields.draft} />
      </S.Columns>
      <ConfirmDialog
        open={!!ready}
        title={ready?.question}
        message={ready?.body.title}
        confirmLabel="Send"
        loading={fields.disabled}
        onConfirm={() => void confirm()}
        onClose={dismiss}
      />
    </S.Stack>
  );
}

function WayBack({ disabled, close }: { disabled: boolean; close: () => void }) {
  return (
    <Back
      href={path}
      onClick={(event) => {
        event.preventDefault();
        if (!disabled) {
          close();
        }
      }}
    >
      <ChevronLeftIcon size={18} />
      {heading}
    </Back>
  );
}
