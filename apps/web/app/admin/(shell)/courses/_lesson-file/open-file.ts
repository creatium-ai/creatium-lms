import { authorFilePath } from '../../../../_api/lesson-file';
import { pageLms } from '../../../../_lms/page-lms';
import { forLms } from '../../../../_lms/page-param';

/** A PDF shows in a new tab. The browser saves a Word file or slides. */
export const openFile = (fileId: string): void => {
  window.open(forLms(authorFilePath(fileId), pageLms()), '_blank', 'noopener');
};
