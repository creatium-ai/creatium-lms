import { ROLE_LABELS } from '../admin/_menu/access';
import { CHOOSE_LMS_TITLE, NEW_LMS_TITLE } from './paths';

/** The page to choose an LMS on. */
export const CHOOSE_COPY = {
  title: CHOOSE_LMS_TITLE as string,
  newLms: NEW_LMS_TITLE as string,
};

/** What a person is in an LMS. */
export const ROLE_COPY = { ...ROLE_LABELS, learner: 'Learner' };
