'use client';

import type { JSX } from 'react';
import type { ImportedCourse } from '../../../../_api/course-file-answer';
import { FILE_COPY } from '../_copy/course-file';
import { FileScreen } from './FileScreen';
import { lookAtFile } from './look';
import { Made } from './Made';
import { lookText, refusalText } from './refusals';
import type { FileWay } from './run';
import { sendCourseFile } from './send';

const WAY: FileWay<ImportedCourse> = {
  look: async (file) => {
    const problem = await lookAtFile(file);
    return problem && lookText(problem);
  },
  send: sendCourseFile,
  refusal: (end) => refusalText(end),
  unclear: FILE_COPY.unclear,
};

/** Makes a draft from the file of a course. */
export const CourseFileScreen = (): JSX.Element => (
  <FileScreen words={FILE_COPY} way={WAY} Made={Made} />
);
