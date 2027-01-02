'use client';

import { useState } from 'react';
import { fieldId } from '../_form/useCourseForm';
import type { LessonTools } from '../_tool/load';
import { TOOL_FIELD_ID } from '../_tool/ToolField';
import { linkFor } from '../_tool/tool-link';
import { useLessonTools } from '../_tool/useLessonTools';
import type { DraftItem } from './draft';
import { OPENING_ID } from './OpeningField';
import {
  checkTool,
  EMPTY_TOOL,
  nameOfTool,
  toolValuesOf,
  type ToolErrors,
  type ToolValues,
} from './tool-lesson';

/** The field that the first of them is about. */
function fieldOf(errors: ToolErrors): string {
  if (errors.tool) {
    return TOOL_FIELD_ID;
  }
  if (errors.opens) {
    return OPENING_ID;
  }
  return fieldId(errors.title ? 'title' : 'url');
}

const focusField = (id: string): void => document.getElementById(id)?.focus();
export const focusName = (): void => focusField(fieldId('title'));

/** A new lesson has nothing to choose while tools are off. One that is there keeps its tool. */
const forNew = (view: LessonTools | null): LessonTools | null =>
  view?.kind === 'list' && view.isOff ? { kind: 'off' } : view;

/** The tool that was chosen, or the only one there is. */
function chosenOf(view: LessonTools | null, toolId: string | null): string | null {
  if (view?.kind !== 'list' || toolId !== null) {
    return toolId;
  }
  const [only, ...others] = view.tools;
  return others.length === 0 ? (only?.id ?? null) : null;
}

export interface ToolLessonOptions {
  /** The lesson to change, or null for a new one. */
  was: DraftItem | null;
  /** Whether the tools are to be there. */
  isWanted: boolean;
}

/** What is typed about a lesson that opens an outside tool, and what is wrong with it. */
export function useToolLesson({ was, isWanted }: ToolLessonOptions) {
  const { view: loaded, retry } = useLessonTools(isWanted);
  const view = was ? loaded : forNew(loaded);
  const [typed, setTyped] = useState<ToolValues>(() => (was ? toolValuesOf(was) : EMPTY_TOOL));
  const [errors, setErrors] = useState<ToolErrors>({});
  const values = { ...typed, toolId: chosenOf(view, typed.toolId) };
  const tools = view?.kind === 'list' ? view.tools : [];
  const tool = tools.find(({ id }) => id === values.toolId)?.name;

  const set = (change: Partial<ToolValues>) => {
    setErrors({});
    setTyped((now) => ({ ...now, ...('url' in change && { choiceId: undefined }), ...change }));
  };
  const choose = (toolId: string) =>
    set({ toolId, url: linkFor(toolId, values, was ? toolValuesOf(was) : undefined) });
  /** The lesson, or null after saying what is wrong and going to it. */
  const check = (key: string): DraftItem | null => {
    const checked = checkTool({ values, tool, was, key });
    if (checked.ok) {
      setErrors({});
      return checked.item;
    }
    setErrors(checked.errors);
    focusField(fieldOf(checked.errors));
    return null;
  };
  return {
    view,
    retry,
    values,
    errors,
    set,
    choose,
    check,
    name: nameOfTool(values, tool),
    toolName: tool,
    isTyped: typed.title.trim() !== '' || typed.url.trim() !== '',
  };
}

export type ToolLesson = ReturnType<typeof useToolLesson>;
