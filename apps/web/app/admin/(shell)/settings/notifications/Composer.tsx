import { ChevronLeftIcon, ConfirmDialog, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import { Back } from '../../../_ui/settings-styles';
import { sendAction } from './actions';
import { errors, heading, path, uncertain, write } from './copy';
import { blank, prepare, type Draft, type Ready } from './draft';
import { Choices, Words } from './Fields';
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

function useDraft(blocked: boolean) {
  const [draft, change] = useState(blank);
  const [ready, ask] = useState<Prompt | null>(null);
  const [error, say] = useState<string>();
  function set(patch: Partial<Draft>) {
    say(undefined);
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
    say(undefined);
    ask(result);
  }
  return { draft, set, ready, ask, error, say, submit };
}

function useSend({ finish, review, blocked }: ComposerProps) {
  const { draft, set, ready, ask, error, say, submit } = useDraft(blocked);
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
    const message = errors[result.kind];
    if (!message) {
      finish('uncertain');
    }
    say(message ?? uncertain);
  }
  const fields = { draft, set, disabled };
  return { fields, error, ready, submit, confirm, dismiss: () => ask(null) };
}

export function Composer(props: ComposerProps) {
  const { fields, error, ready, submit, confirm, dismiss } = useSend(props);
  const back = <WayBack {...props} disabled={fields.disabled} />;
  return (
    <S.Stack data-writing>
      <PageHeader title={write} breadcrumbs={back} />
      <S.Columns>
        <S.FormCard>
          <form onSubmit={submit}>
            <Words {...fields} />
            {error && (
              <Notice tone="warning" role="alert">
                {error}
              </Notice>
            )}
            <Choices {...fields} disabled={fields.disabled || props.blocked} />
          </form>
        </S.FormCard>
        <Preview draft={fields.draft} />
      </S.Columns>
      {props.children}
      <ConfirmDialog
        key={ready?.retry ? 'retry' : 'send'}
        open={!!ready}
        title={ready?.retry ? 'Check the list first. Send again?' : ready?.question}
        message={ready?.body.title}
        confirmLabel="Send"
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
