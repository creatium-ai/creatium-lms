import type { JSX } from 'react';
import { enrolPath } from '../(shell)/courses/_course/LiveScreen';
import { publishPath } from '../(shell)/courses/_course/model';
import { COURSE as C } from './copy';
import type { Given } from './give-course';
import * as R from './ready-styles';

/** What is left to do before everyone invited sees their course. Nothing, when all went well. */
export function CourseNote({ course }: { course: Given }): JSX.Element | null {
  const { id, published, left } = course;
  if (left.length > 0) {
    return (
      <R.Address>
        <span>{C.left(left)}</span>
        <R.Other href={enrolPath(id)}>{C.enroll}</R.Other>
      </R.Address>
    );
  }
  return published ? null : (
    <R.Address>
      <span>{C.draft}</span>
      <R.Other href={publishPath(id)}>{C.publish}</R.Other>
    </R.Address>
  );
}
