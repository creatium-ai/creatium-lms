import { redirect } from 'next/navigation';
import { learnerPage, learnerTitle } from '../../_guard/learner-page';
import { MY_COURSES_PATH, MY_COURSES_TITLE } from '../../_ui/routes';

export const generateMetadata = learnerTitle(MY_COURSES_TITLE);

/** The courses to join are on the Courses page now. Links to the old address still work. */
export default learnerPage(() => redirect(MY_COURSES_PATH));
