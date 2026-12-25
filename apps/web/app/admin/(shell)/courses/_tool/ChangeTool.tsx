'use client';

import { Button, ConfirmDialog, Dialog, Notice, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Stack } from '../_assigned/styles';
import { EditButton } from '../_outline/details-styles';
import { CHANGE_COPY as C } from './change-copy';
import type { ToolChoice, ToolChoicesView } from './load';
import { ToolField } from './ToolField';
import type { ChangingTool } from './useChangeTool';

interface StepProps {
  tools: readonly ToolChoice[];
  changing: ChangingTool;
}
interface ChangeToolProps {
  view: ToolChoicesView;
  changing: ChangingTool;
}

/** Which tool, and where in it. */
function Fields({ tools, changing }: StepProps): JSX.Element {
  const { chosen, busy, refusal } = changing;
  return (
    <Stack>
      <ToolField
        tools={tools}
        value={chosen.toolId}
        isMissing={false}
        disabled={busy}
        onChange={changing.choose}
      />
      <TextField
        label={C.url}
        hint={C.urlHint}
        type="url"
        inputMode="url"
        value={chosen.url}
        disabled={busy}
        error={refusal.link}
        onChange={(event) => changing.link(event.target.value)}
      />
      <div role="alert">{refusal.form ? <Notice tone="warning">{refusal.form}</Notice> : null}</div>
    </Stack>
  );
}

function Form({ view, changing }: ChangeToolProps): JSX.Element {
  const { step, busy, submit } = changing;
  const close = () => changing.setStep(null);
  return (
    <Dialog
      open={step === 'form'}
      title={C.title}
      description={C.lead}
      busy={busy}
      onClose={close}
      actions={
        <>
          <Button variant="tertiary" disabled={busy} onClick={close}>
            {C.cancel}
          </Button>
          {view.kind === 'list' ? (
            <Button loading={busy} onClick={() => void submit()}>
              {C.save}
            </Button>
          ) : null}
        </>
      }
    >
      {view.kind === 'list' ? (
        <Fields tools={view.tools} changing={changing} />
      ) : (
        <Notice tone="warning">{C.noList}</Notice>
      )}
    </Dialog>
  );
}

/** Asked when people are enrolled, or may be: what they scored in the old tool is hidden. */
function Question({ tools, changing }: StepProps): JSX.Element {
  const name = tools.find(({ id }) => id === changing.chosen.toolId)?.name ?? '';
  return (
    <ConfirmDialog
      open={changing.step === 'question'}
      title={C.question(name)}
      message={C.effect}
      confirmLabel={C.action}
      loading={changing.busy}
      onClose={() => changing.setStep('form')}
      onConfirm={() => void changing.confirm()}
    />
  );
}

/** Gives a course that opens an outside tool another tool, or another link in the same one. */
export function ChangeTool({ view, changing }: ChangeToolProps): JSX.Element {
  return (
    <>
      <EditButton type="button" onClick={changing.open}>
        {C.action}
      </EditButton>
      <Form view={view} changing={changing} />
      <Question tools={view.kind === 'list' ? view.tools : []} changing={changing} />
    </>
  );
}

export function ToolChanged({ isDone }: Pick<ChangingTool, 'isDone'>): JSX.Element {
  return <div role="status">{isDone ? <Notice tone="info">{C.done}</Notice> : null}</div>;
}
