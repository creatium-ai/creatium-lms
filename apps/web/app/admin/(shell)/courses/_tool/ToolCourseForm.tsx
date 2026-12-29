'use client';

import { ContentUrl } from '@open-lms/contracts';
import { Button, TextField } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import { ActionLink } from '../../../_ui/parts';
import { addToolCourseAction } from '../_actions/actions';
import { failureText } from '../_copy/reasons';
import type { FormValues } from '../_form/course-form';
import { DetailFields } from '../_form/CourseFields';
import { Problem } from '../_form/CourseForm';
import * as S from '../_form/styles';
import {
  fieldId,
  SUBMIT_ID,
  useCourseForm,
  type Problem as SaveProblem,
} from '../_form/useCourseForm';
import { LeaveUnsaved } from '../_leave/LeaveQuestion';
import { ChooseContent } from './ChooseContent';
import type { ToolChoice } from './load';
import { TOOL_COPY as C } from './tool-copy';
import { TOOL_FIELD_ID, ToolField } from './ToolField';

export interface ToolCourseFormProps {
  tools: readonly ToolChoice[];
  /** The tool to start with: the one it was opened for, or the only one. */
  chosen: string | null;
  /** The tool it was opened for is no longer there. */
  isGone: boolean;
  initial: FormValues;
  categories?: readonly string[];
  cancelHref: string;
}

/** The tool beside the course's own fields: the course cannot be sent without one. */
function useTool(chosen: string | null, isGone: boolean) {
  const [tool, select] = useState(chosen);
  const [link, setLink] = useState<{ url: string; choiceId?: string }>({ url: '' });
  const setTool = (id: string) => {
    select(id);
    setLink({ url: '' });
  };
  // What was chosen when a tool was refused: nothing yet, if the one asked for is gone.
  const [refused, setRefused] = useState(isGone ? chosen : undefined);
  const [isAsked, setIsAsked] = useState(false);
  const isMissing = tool === null;
  const invalid = link.url.trim() !== '' && !ContentUrl.safeParse(link.url.trim()).success;
  const error =
    invalid && isAsked ? 'Enter a full web address without a username or password.' : undefined;
  const ask = (hasName: boolean) => {
    setIsAsked(true);
    if (!isMissing && invalid && hasName) {
      document.getElementById(fieldId('url'))?.focus();
    }
    if (isMissing && hasName) {
      document.getElementById(TOOL_FIELD_ID)?.focus();
    }
  };
  const isRefused = tool === refused;
  const isShownMissing = isMissing && isAsked;
  return {
    tool,
    setTool,
    link,
    setLink,
    isMissing,
    isShownMissing,
    isRefused,
    setRefused,
    ask,
    invalid,
    error,
  };
}

function useToolCourse({ initial, chosen, isGone }: ToolCourseFormProps) {
  const tool = useTool(chosen, isGone);
  const form = useCourseForm({
    initial,
    rules: { contentFixed: true },
    isIncomplete: tool.isMissing || tool.invalid,
    hasMore: !!tool.link.url,
    mark: 'added',
    save: async (values) => {
      tool.setRefused(undefined);
      const result = await addToolCourseAction(
        values,
        tool.link.url.trim() ? { kind: 'lti', toolId: tool.tool, ...tool.link } : tool.tool,
      );
      if (result.kind === 'conflict') {
        tool.setRefused(tool.tool);
      }
      return result;
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    tool.ask(form.values.title.trim() !== '');
    void form.submit();
  };
  return { form, tool: { ...tool, error: tool.error ?? form.errors.url }, submit };
}

/** After no answer, or a broken one, the draft may be there: saving again would make a second one. */
function problemText(problem: SaveProblem | null, isRefused: boolean): string | null {
  if (problem === null || problem.kind === 'conflict') {
    return isRefused ? C.toolRefused : null;
  }
  const text = failureText(problem, C.toolRefused);
  const mayBeSaved = problem.kind === 'unreachable' || problem.kind === 'failed';
  return mayBeSaved ? `${text} ${C.lookFirst}` : text;
}

/** The name of the course, what it is about, and the tool it opens. */
export function ToolCourseForm(props: ToolCourseFormProps): JSX.Element {
  const { tools, categories, cancelHref } = props;
  const { form, tool, submit } = useToolCourse(props);
  const { values, errors, set, busy, problem } = form;
  return (
    <S.FormCard>
      <S.Form noValidate aria-label={C.form} onSubmit={submit}>
        <DetailFields {...{ values, errors, set, categories }} disabled={busy} />
        <ToolField
          tools={tools}
          value={tool.tool}
          isMissing={tool.isShownMissing}
          disabled={busy}
          onChange={tool.setTool}
        />
        <ToolLink {...{ tool, busy, set, tools }} />
        <Problem text={problemText(problem, tool.isRefused)} />
        <S.Buttons>
          <ActionLink href={cancelHref}>{C.cancel}</ActionLink>
          <Button id={SUBMIT_ID} type="submit" size="lg" loading={busy}>
            {C.save}
          </Button>
        </S.Buttons>
      </S.Form>
      {form.isUnsaved ? <LeaveUnsaved isSaving={busy} leave={form.leave} /> : null}
    </S.FormCard>
  );
}

function ToolLink({
  tool,
  busy,
  set,
  tools,
}: Pick<ReturnType<typeof useToolCourse>, 'tool'> & {
  busy: boolean;
  set: (values: Partial<FormValues>) => void;
  tools: readonly ToolChoice[];
}): JSX.Element {
  return (
    <>
      <ChooseContent
        tools={tools}
        id={tool.tool}
        disabled={busy}
        onPick={({ title, url, choiceId }) => {
          tool.setLink({ url, choiceId });
          if (title) {
            set({ title });
          }
        }}
      />
      <TextField
        id={fieldId('url')}
        error={tool.error}
        label={C.link}
        hint={C.linkHint}
        type="url"
        value={tool.link.url}
        disabled={busy}
        onChange={(event) => tool.setLink({ url: event.target.value })}
      />
    </>
  );
}
