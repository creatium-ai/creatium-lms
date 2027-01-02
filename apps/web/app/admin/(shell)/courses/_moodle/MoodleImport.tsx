'use client';

import { MOODLE_FILE_TYPE } from '@open-lms/contracts';
import type { JSX } from 'react';
import { ImportedMoodleCourse } from '../../../../_api/course-file-answer';
import { MOODLE_COPY } from '../_copy/moodle';
import { stateOf } from '../_course/model';
import { nextWay } from '../_course/ways';
import { FileScreen } from '../_file/FileScreen';
import { MadeCourse } from '../_file/Made';
import { refusalText } from '../_file/refusals';
import type { FileWay } from '../_file/run';
import { sendTo } from '../_file/send';
import { LeftOut } from './LeftOut';
import { lookAtBackup } from './look';
import { MOODLE_REFUSALS } from './refusals';

const WAY: FileWay<ImportedMoodleCourse> = {
  look: lookAtBackup,
  send: sendTo({
    address: '/admin-api/courses/from-moodle',
    type: MOODLE_FILE_TYPE,
    shape: ImportedMoodleCourse,
  }),
  refusal: (end) => refusalText(end, MOODLE_REFUSALS),
  unclear: MOODLE_COPY.unclear,
};

function Made({ course, leftOut }: ImportedMoodleCourse): JSX.Element {
  const state = stateOf(course);
  // Everything in the backup can be something that is no lesson here.
  const way = state === 'no_content' ? nextWay(course, state) : null;
  return (
    <MadeCourse course={course} next={way ? { ...way, text: MOODLE_COPY.noLessons } : undefined}>
      <LeftOut {...leftOut} />
    </MadeCourse>
  );
}

/** Makes a draft from the backup of a course in Moodle. */
export const MoodleImport = (): JSX.Element => (
  <FileScreen words={MOODLE_COPY} way={WAY} Made={Made} />
);
