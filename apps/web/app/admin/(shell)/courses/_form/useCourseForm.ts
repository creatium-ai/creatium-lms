'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { SaveResult } from '../_actions/change';
import { coursePath } from '../_course/model';
import { useIsLeft } from '../_modules/useIsLeft';
import {
  checkForm,
  hasChanges,
  type FieldErrors,
  type FormRules,
  type FormValues,
} from './course-form';
import { FIELDS, type Field } from './form-copy';
import { pageError } from './video-page';

export const fieldId = (field: Field): string => `course-${field}`;

/** Puts focus on the first field an error names, in the order the form shows them. */
export function focusFirst(errors: FieldErrors): void {
  const first = FIELDS.find((field) => errors[field] !== undefined);
  if (first) {
    window.requestAnimationFrame(() => document.getElementById(fieldId(first))?.focus());
  }
}

export const SUBMIT_ID = 'course-submit';

// The fields were turned off while sending, which dropped focus from the one Enter was pressed in.
function focusSubmit(): void {
  window.requestAnimationFrame(() => {
    if (document.activeElement === document.body) {
      document.getElementById(SUBMIT_ID)?.focus();
    }
  });
}

export type Problem = Exclude<SaveResult, { kind: 'saved' } | { kind: 'invalid' }>;

export interface CourseFormOptions {
  initial: FormValues;
  rules?: FormRules;
  /** Something beside these fields is missing: they are checked, and nothing is sent. */
  isIncomplete?: boolean;
  /** What the course's page then says was done. */
  mark?: 'added' | 'changed';
  /** Something beside these fields was changed, which leaving would lose too. */
  hasMore?: boolean;
  /** The page to go on to, in place of the course's own. */
  next?: (id: string) => string;
  /** What the form takes over when the course was found changed by somebody else. */
  taken?: () => Partial<FormValues>;
  /** Sends the form; the server checks it again. */
  save: (values: FormValues) => Promise<SaveResult>;
}

/** Whether leaving now would lose something, and the two ways to go. */
function useLeaving(isChanged: boolean, { mark = 'changed', next }: CourseFormOptions) {
  const router = useRouter();
  const isLeft = useIsLeft();
  const [isSaved, setIsSaved] = useState(false);
  const leave = () => {
    isLeft.current = true;
  };
  const goToCourse = (id: string) => {
    setIsSaved(true);
    // Whoever left while it was being saved stays away.
    if (!isLeft.current) {
      router.push(next ? next(id) : `${coursePath(id)}?${mark}=1`);
    }
  };
  return { isUnsaved: isChanged && !isSaved, leave, goToCourse };
}

function useTyped({ initial, hasMore = false }: CourseFormOptions, onKind: () => void) {
  const [values, setValues] = useState(initial);
  const set = (change: Partial<FormValues>) => {
    setValues((now) => ({ ...now, ...change }));
    if (change.kind !== undefined) {
      onKind();
    }
  };
  return { values, set, isChanged: hasMore || hasChanges(initial, values) };
}

/** What is wrong on the fields, and what is wrong with the rest. */
function useWrong() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  // An address that is wrong for one type may be right for the other.
  const clearAddress = () => setErrors(({ url: _url, ...others }) => others);
  const showErrors = (wrong: FieldErrors) => {
    setErrors(wrong);
    focusFirst(wrong);
  };
  return { errors, showErrors, clearAddress, problem, setProblem };
}

const UNANSWERED: SaveResult = { kind: 'unreachable' };

/** What the form takes over from the course as it is by now. */
const storedOf = (result: SaveResult): Partial<FormValues> =>
  result.kind === 'category_moved' ? { category: result.category } : {};

/** The state of the course form: what is typed, what is wrong, and sending it once. */
export function useCourseForm(options: CourseFormOptions) {
  const { initial, rules, isIncomplete, save } = options;
  const { errors, showErrors, clearAddress, problem, setProblem } = useWrong();
  const { values, set, isChanged } = useTyped(options, clearAddress);
  const { goToCourse, ...leaving } = useLeaving(isChanged, options);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const finish = (result: SaveResult) => {
    if (result.kind === 'saved') {
      goToCourse(result.id);
      return;
    }
    sending.current = false;
    setBusy(false);
    if (result.kind === 'invalid') {
      showErrors(result.errors);
    } else {
      set(result.kind === 'changed_meanwhile' ? (options.taken?.() ?? {}) : storedOf(result));
      setProblem(result);
      focusSubmit();
    }
  };

  const submit = async () => {
    if (sending.current) {
      return;
    }
    const checked = checkForm(values, rules);
    setProblem(null);
    const wrong = { ...(checked.ok ? {} : checked.errors), ...pageError(values, initial) };
    showErrors(wrong);
    if (Object.keys(wrong).length > 0 || isIncomplete) {
      return;
    }
    sending.current = true;
    setBusy(true);
    finish(await save(values).catch(() => UNANSWERED));
  };

  return { values, set, errors, problem, busy, submit, ...leaving };
}
