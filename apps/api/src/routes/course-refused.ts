import { type CourseChangeResult } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { noSuchTool } from './course-content.js';
import { noSuchCourse } from './course-shapes.js';

type Refusal = Exclude<CourseChangeResult['status'], 'updated' | 'not_found' | 'no_such_tool'>;
export const REFUSED: Record<Refusal, string> = {
  kind_in_use: 'People have started this course, so its kind cannot change',
  not_launchable:
    'A published course needs content that can be opened, and a video needs its length',
  no_file: 'This course has no uploaded video to keep. Upload one or give an address.',
  has_modules: 'This course is made of modules, so its content is changed there',
};

export const publishedMeanwhile = () =>
  new ApiError('conflict', 'This course was published meanwhile, so nothing was saved', [
    { path: 'wasPublished', message: 'Learners get what is saved now. Send true to save it' },
  ]);

export function refusedChange(status: Exclude<CourseChangeResult['status'], 'updated'>): ApiError {
  if (status === 'no_such_tool') {
    return noSuchTool();
  }
  return status === 'not_found' ? noSuchCourse() : new ApiError('conflict', REFUSED[status]);
}
