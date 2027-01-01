import { ConfirmDialog } from '@open-lms/maker-ui';
import type { Ready } from './draft';
import { LinkCheck, useLinkCheck } from './LinkCheck';

export type Prompt = Ready & { retry?: boolean };

interface SendQuestionProps {
  ready: Prompt | null;
  busy: boolean;
  confirm: () => void;
  dismiss: () => void;
}

function wordsOf({ body, question, retry }: Prompt) {
  const action = body.sendAt ? 'Schedule' : 'Send';
  return {
    title: retry ? `Check the list first. ${action} again?` : question,
    message: body.title,
    confirmLabel: action,
  };
}
const nothing = { title: undefined, confirmLabel: 'Send' };

/** The last question before a message goes out, with what is wrong with its link. */
export function SendQuestion({ ready, busy, confirm, dismiss }: SendQuestionProps) {
  const link = useLinkCheck(ready?.body);
  return (
    <ConfirmDialog
      key={ready?.retry ? 'retry' : 'send'}
      open={!!ready}
      {...(ready ? wordsOf(ready) : nothing)}
      loading={busy || link.checking}
      phone="sheet"
      onConfirm={confirm}
      onClose={dismiss}
    >
      {ready?.body.courseId && <LinkCheck {...link} />}
    </ConfirmDialog>
  );
}
