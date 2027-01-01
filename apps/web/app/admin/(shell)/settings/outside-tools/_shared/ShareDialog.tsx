'use client';

import type { LtiSharedCourse } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { newId } from '../../../../../_ui/new-id';
import { CoursePicker } from '../../../courses/_assigned/CoursePicker';
import { shareCourseAction } from './actions';
import { AddressesDialog } from './AddressesDialog';
import type { SharedResult } from './changes';
import * as C from './copy';
import { FormDialog } from './FormDialog';
import type { SharedDialogProps } from './RemoveShared';

const NAME_LENGTH = 200;

interface Picked {
  id: string;
  title: string;
  published: boolean;
}

/** What keeps the form from being sent. Nothing is asked of the server for it. */
function missing(name: string, course: Picked | null): string | null {
  if (name.trim() === '') {
    return C.ADD.noName;
  }
  if (course === null) {
    return C.ADD.missing;
  }
  return course.published ? null : C.ADD.draft;
}

function problemOf(result: SharedResult | null): string | null {
  if (result === null || result.kind === 'saved') {
    return null;
  }
  return 'reason' in result
    ? C.reasonText(result.reason, result.requestId)
    : C.reasonText('failed', null);
}

/** Chooses the course, and then shows our addresses for it. */
export function ShareDialog(props: Omit<SharedDialogProps, 'shared'>): JSX.Element {
  const { open, changes, onClose } = props;
  const [addKey] = useState(newId);
  const [name, setName] = useState('');
  const [course, setCourse] = useState<Picked | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [shared, setShared] = useState<LtiSharedCourse | null>(null);
  if (shared) {
    return <AddressesDialog open={open} shared={shared} onClose={onClose} />;
  }
  const submit = async (): Promise<void> => {
    const lacks = missing(name, course);
    setProblem(lacks);
    if (lacks !== null) {
      return;
    }
    const input = { name, courseId: course?.id, addKey };
    const result = await changes.run<SharedResult>(() => shareCourseAction(input));
    setProblem(problemOf(result));
    if (result?.kind === 'saved') {
      setShared(result.shared);
    }
  };
  const { pending } = changes;
  const form = { title: C.ADD.title, copy: C.ADD, pending, problem };
  return (
    <FormDialog open={open} {...form} onClose={onClose} onSubmit={() => void submit()}>
      <TextField
        {...C.NAME}
        value={name}
        maxLength={NAME_LENGTH}
        autoComplete="off"
        onChange={(event) => setName(event.target.value)}
      />
      <CoursePicker label={C.COURSE} picked={course} disabled={pending} onPick={setCourse} />
    </FormDialog>
  );
}
