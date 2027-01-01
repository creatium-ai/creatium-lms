'use client';

import { shownModules, type PictureBody } from '@open-lms/contracts';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  checkForm,
  EMPTY_FORM,
  type FieldErrors,
  type FormCheck,
  type FormValues,
} from '../_form/course-form';
import type { Reading } from '../_cover/useReading';
import { focusFirst } from '../_form/useCourseForm';
import type { Change } from '../_modules/changes';
import { NEW_EDIT, withChange, type Edit } from '../_modules/edit';
import { stepOf, stepPath, type Step } from './steps';
import { stillWrong } from './still-wrong';
import { useKeptCourse, type KeptCourseState } from './useKeptCourse';
import { useUpload } from './useUpload';

const checkDetails = (values: FormValues): FormCheck =>
  checkForm({ ...values, url: '' }, { contentOptional: true });

/** Asks before a reload or a closed tab loses what was typed. Nothing is saved before the end. */
function useLeaveWarning(active: boolean): void {
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);
}

const availableStep = (step: Step, needsRequired: boolean): Step =>
  step === 'preview' && needsRequired ? 'content' : step;

/** The step in the address. After a reload it may name a later one while nothing is typed any more. */
function useStep(isNamed: boolean, needsRequired: boolean): Step {
  const asked = stepOf(useSearchParams().get('step'));
  const step = isNamed ? availableStep(asked, needsRequired) : 'details';
  useEffect(() => {
    if (step !== asked) {
      window.history.replaceState(null, '', stepPath(step));
    }
  }, [step, asked]);
  return step;
}

export interface NewCourseState extends KeptCourseState {
  step: Step;
  needsRequired: boolean;
  /** New each time something that needs a required lesson was asked for without one. */
  blocked: object | null;
  askRequired: () => void;
  values: FormValues;
  errors: FieldErrors;
  /** Its modules, as they are here and as they were last saved. */
  edit: Edit;
  /** How often something was typed or changed. */
  changes: number;
  /** Something was typed that leaving would lose. */
  touched: boolean;
  /** The person's own picture, chosen or not. */
  upload: PictureBody | null;
  /** The same when it is the chosen one: to be sent once the course is there. */
  picture: PictureBody | null;
  isPictureLost: boolean;
  /** Their file while it is made smaller. The last step waits for it. */
  reading: Reading;
  set: (change: Partial<FormValues>) => void;
  apply: (change: Change) => void;
  go: (step: Step) => void;
  /** The server refused the name or the description: back to where they are typed. */
  refuseDetails: (errors: FieldErrors) => void;
}

/** What is typed and chosen, and what is wrong with it. */
function useTyped() {
  const [values, setValues] = useState(EMPTY_FORM);
  const [edit, setEdit] = useState(NEW_EDIT);
  const [changes, setChanges] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const set = (change: Partial<FormValues>) => {
    setValues((now) => ({ ...now, ...change }));
    setErrors((shown) => stillWrong(shown, checkDetails({ ...values, ...change })));
    setChanges((count) => count + 1);
  };
  const apply = (change: Change) => {
    setEdit((now) => withChange(now, change));
    setChanges((count) => count + 1);
  };
  return { typed: { values, edit, changes, errors, set, apply }, setValues, setEdit, setErrors };
}

/** What is typed for a new course, and which of its three steps is shown. */
export function useNewCourse(owner: string): NewCourseState {
  const { typed, setValues, setEdit, setErrors } = useTyped();
  const { values, edit, set } = typed;
  const { setNoUpload, hasOwnPicture, ...own } = useUpload(values.coverPhoto, () =>
    set({ coverPhoto: '' }),
  );
  const lessons = shownModules(edit.draft).flatMap(({ items }) => items);
  const needsRequired = lessons.length > 0 && lessons.every((item) => item.optional);
  const [blocked, setBlocked] = useState<object | null>(null);
  const step = useStep(checkDetails(values).ok, needsRequired);
  const touched = values !== EMPTY_FORM || edit !== NEW_EDIT || hasOwnPicture;
  useLeaveWarning(touched);
  const kept = useKeptCourse(
    { owner, step, values, edit, hasOwnPicture, touched },
    { setValues, setEdit, setErrors, setNoUpload },
  );

  const show = (next: Step) =>
    next === step ? undefined : window.history.pushState(null, '', stepPath(next));
  const refuseDetails = (refused: FieldErrors) => {
    setErrors(refused);
    show('details');
    focusFirst(refused);
  };
  const go = (next: Step) => {
    const checked = checkDetails(values);
    if (!checked.ok) {
      refuseDetails(checked.errors);
      return;
    }
    setErrors({});
    const available = availableStep(next, needsRequired);
    setBlocked(available === next ? null : {});
    show(available);
  };
  const required = { needsRequired, blocked, askRequired: () => setBlocked({}) };
  return { step, ...required, touched, ...typed, ...own, go, refuseDetails, ...kept };
}
