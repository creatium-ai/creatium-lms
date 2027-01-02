'use client';

import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { Notice, Switch, TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { OFF } from '../../settings/outside-tools/_copy/screen';
import { AssessmentSkills } from '../_form/AssessmentSkills';
import { useAddonOf } from '../_addons/LessonAddons';
import { fieldId } from '../_form/useCourseForm';
import { NoTools } from '../_tool/NoTools';
import { TOOL_COPY } from '../_tool/tool-copy';
import { ChooseContent } from '../_tool/ChooseContent';
import type { ToolChoice } from '../_tool/load';
import { ToolField } from '../_tool/ToolField';
import { ADD_COPY, ADDON, SETTINGS_TEXT } from './_add/add-copy';
import * as S from './_add/add-styles';
import { EDITOR_COPY as C } from './editor-copy';
import { NoResultYet } from './NoResultYet';
import { openingValues } from './opening';
import { OpeningField } from './OpeningField';
import type { ToolLesson } from './useToolLesson';

export interface ToolLessonFieldsProps {
  lesson: ToolLesson;
  /** People have opened it: another tool would hide the scores they have. */
  isStarted?: boolean;
  /** Which module it goes to, where that can be chosen. */
  into?: ReactNode;
  /** Only for a new lesson of this add-on: which tool it opens is not asked. */
  addonId?: string;
  /** It is no part of a course there, so it cannot be optional or open later. */
  inLibrary?: boolean;
}

/** Why the tool of a lesson cannot be changed now. Undefined when it can. */
function whyFixed(isOff: boolean, isStarted = false): string | undefined {
  if (isOff) {
    return `${OFF.title}. ${OFF.body}`;
  }
  return isStarted ? C.kindFixed : undefined;
}

const InCourse = ({ values, set, errors }: ToolLesson) => (
  <>
    <Switch
      label="Optional"
      checked={values.optional ?? false}
      onChange={(optional) => set({ optional })}
    />
    <OpeningField
      values={values.opens ?? openingValues(null)}
      error={errors.opens}
      onChange={(opens) => set({ opens })}
    />
  </>
);

const NameField = ({ values, set, errors }: ToolLesson): JSX.Element => (
  <TextField
    id={fieldId('title')}
    label={ADD_COPY.name}
    placeholder={ADD_COPY.nameExample}
    maxLength={MAX_TITLE_LENGTH}
    value={values.title}
    error={errors.title}
    onChange={(event) => set({ title: event.target.value })}
  />
);

function Assessment({ lesson, disabled }: { lesson: ToolLesson; disabled: boolean }) {
  const { values, set } = lesson;
  return (
    <>
      <Switch
        label="Assessment"
        disabled={disabled}
        checked={values.assessment ?? false}
        onChange={(assessment) => set({ assessment })}
      />
      {values.assessment && (
        <AssessmentSkills
          disabled={disabled}
          skillIds={values.skillIds}
          onChange={(skillIds) => set({ skillIds })}
        />
      )}
    </>
  );
}

/** Who makes the add-on, or why a lesson of it is of no use now. */
function AddonSaid({ id, tools }: { id: string; tools: readonly ToolChoice[] }): JSX.Element {
  const addon = useAddonOf(id);
  const tool = tools.find((one) => one.id === id);
  if (!tool || tool.isStopped) {
    return <Notice tone="warning">{tool ? ADDON.isStopped : ADDON.isGone}</Notice>;
  }
  return <S.Note>{addon ? ADDON.madeBy(addon.maker) : null}</S.Note>;
}

interface WhichProps extends Pick<ToolLessonFieldsProps, 'lesson' | 'addonId'> {
  tools: readonly ToolChoice[];
  /** Why another one cannot be chosen now. */
  fixed?: string;
}

/** The tool it opens: chosen from the list, or the add-on whose card was pressed. */
function Which({ lesson, addonId, tools, fixed }: WhichProps): JSX.Element {
  return addonId ? (
    <AddonSaid id={addonId} tools={tools} />
  ) : (
    <ToolField
      tools={tools}
      value={lesson.values.toolId}
      isMissing={lesson.errors.tool === true}
      disabled={fixed !== undefined}
      hint={fixed}
      onChange={lesson.choose}
    />
  );
}

/** A lesson in an outside tool: which one, what it is called, and where in the tool it starts. */
export function ToolLessonFields({ lesson, into, ...where }: ToolLessonFieldsProps): JSX.Element {
  const { view, values, errors, set } = lesson;
  if (view?.kind !== 'list') {
    return <NoTools view={view} onRetry={lesson.retry} />;
  }
  const isOff = view.isOff === true;
  const fixed = whyFixed(isOff, where.isStarted);
  return (
    <S.Steps>
      <Which lesson={lesson} addonId={where.addonId} tools={view.tools} fixed={fixed} />
      {!isOff && (
        <ChooseContent
          tools={view.tools}
          id={values.toolId}
          onPick={({ choiceId, url, title }) => set({ choiceId, url, ...(title && { title }) })}
        />
      )}
      <S.Two>
        <NameField {...lesson} />
        {into}
      </S.Two>
      <LinkField {...{ values, set, errors, isOff }} />
      {where.inLibrary ? null : <InCourse {...lesson} />}
      <Assessment lesson={lesson} disabled={isOff} />
      <div>
        <S.Note>{`${SETTINGS_TEXT.tab} ${SETTINGS_TEXT.onResult}`}</S.Note>
        {!values.optional && (
          <NoResultYet tool={view.tools.find(({ id }) => id === values.toolId)} />
        )}
      </div>
    </S.Steps>
  );
}

function LinkField({
  values,
  set,
  errors,
  isOff,
}: Pick<ToolLesson, 'values' | 'set' | 'errors'> & { isOff: boolean }): JSX.Element {
  return (
    <TextField
      id={fieldId('url')}
      label={TOOL_COPY.link}
      hint={TOOL_COPY.linkHint}
      type="url"
      value={values.url}
      disabled={isOff}
      error={errors.url}
      onChange={(event) => set({ url: event.target.value })}
    />
  );
}
