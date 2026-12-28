'use client';

import { Button, ConfirmDialog, Dialog, Notice, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { OFF } from '../../settings/outside-tools/_copy/screen';
import { Stack } from '../_assigned/styles';
import { useAnswerInView } from '../_course/use-answer-in-view';
import { EditButton } from '../_outline/details-styles';
import { CHANGE_COPY as C } from './change-copy';
import type { ToolChoice, ToolChoicesView } from './load';
import { ChooseContent } from './ChooseContent';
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

const toolsOf = (view: ToolChoicesView): readonly ToolChoice[] =>
  view.kind === 'list' ? view.tools : [];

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
      <ChooseContent
        tools={tools}
        id={chosen.toolId}
        disabled={busy}
        onPick={(picked) => changing.setChosen({ toolId: chosen.toolId, ...picked })}
      />
      {chosen.title && <p>{chosen.title}</p>}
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

/** Why there is no tool to choose. Null when there is. */
function whyNone(view: ToolChoicesView): string | null {
  if (view.kind !== 'list') {
    return C.noList;
  }
  return view.isOff ? `${OFF.title}. ${OFF.body}` : null;
}

function Form({ view, changing }: ChangeToolProps): JSX.Element {
  const { step, busy, submit } = changing;
  const none = whyNone(view);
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
          {none === null ? (
            <Button loading={busy} onClick={() => void submit()}>
              {C.save}
            </Button>
          ) : null}
        </>
      }
    >
      {none === null ? (
        <Fields tools={toolsOf(view)} changing={changing} />
      ) : (
        <Notice tone="warning">{none}</Notice>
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
      <Question tools={toolsOf(view)} changing={changing} />
    </>
  );
}

/** Says that it was changed. `tool` is the name above it, which can take more lines than the old. */
export function ToolChanged({
  isDone,
  tool,
}: Pick<ChangingTool, 'isDone'> & { tool?: string }): JSX.Element {
  const place = useAnswerInView(isDone || null, tool);
  return (
    <div role="status" ref={place}>
      {isDone ? <Notice tone="info">{C.done}</Notice> : null}
    </div>
  );
}
