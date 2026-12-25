'use client';

import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { fieldId } from '../_form/useCourseForm';
import { NoTools } from '../_tool/NoTools';
import { TOOL_COPY } from '../_tool/tool-copy';
import { ToolField } from '../_tool/ToolField';
import { ADD_COPY, SETTINGS_TEXT } from './_add/add-copy';
import * as S from './_add/add-styles';
import { EDITOR_COPY as C } from './editor-copy';
import type { ToolLesson } from './useToolLesson';

export interface ToolLessonFieldsProps {
  lesson: ToolLesson;
  /** People have opened it: another tool would hide the scores they have. */
  isStarted?: boolean;
  /** Which module it goes to, where that can be chosen. */
  into?: ReactNode;
}

/** A lesson in an outside tool: which one, what it is called, and where in the tool it starts. */
export function ToolLessonFields(props: ToolLessonFieldsProps): JSX.Element {
  const { lesson, isStarted = false, into } = props;
  const { view, values, errors, set } = lesson;
  if (view?.kind !== 'list') {
    return <NoTools view={view} onRetry={lesson.retry} />;
  }
  return (
    <S.Steps>
      <ToolField
        tools={view.tools}
        value={values.toolId}
        isMissing={errors.tool === true}
        disabled={isStarted}
        hint={isStarted ? C.kindFixed : undefined}
        onChange={(toolId) => set({ toolId })}
      />
      <S.Two>
        <TextField
          id={fieldId('title')}
          label={ADD_COPY.name}
          placeholder={ADD_COPY.nameExample}
          maxLength={MAX_TITLE_LENGTH}
          value={values.title}
          onChange={(event) => set({ title: event.target.value })}
        />
        {into}
      </S.Two>
      <TextField
        id={fieldId('url')}
        label={TOOL_COPY.link}
        hint={TOOL_COPY.linkHint}
        type="url"
        value={values.url}
        error={errors.url}
        onChange={(event) => set({ url: event.target.value })}
      />
      <S.Note>{`${SETTINGS_TEXT.tab} ${SETTINGS_TEXT.onResult}`}</S.Note>
    </S.Steps>
  );
}
