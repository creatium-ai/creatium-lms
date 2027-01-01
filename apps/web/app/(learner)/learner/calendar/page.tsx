import { readMyCalendar } from '../../../_api/calendar-events';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { CALENDAR_TITLE } from '../../_ui/routes';
import { Agenda } from './Agenda';

export const generateMetadata = learnerTitle(CALENDAR_TITLE);

export default learnerPage(async () => {
  const result = await readMyCalendar();
  return result.ok ? <Agenda items={result.data.items} /> : learnerFailure(result.failure);
});
