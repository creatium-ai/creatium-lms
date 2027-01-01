import { fetchEvents } from '../../../_api/calendar-events';
import { adminPage, adminTitle } from '../../_guard/admin-page';
import { problemOf } from '../../_list/problem';
import type { AddressParams } from '../../_list/search-state';
import { CalendarScreen } from './_screen/CalendarScreen';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('calendar');

export default adminPage('calendar', async ({ me, entry }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const when = params.when === 'past' ? 'past' : 'coming';
  const answer = await fetchEvents(when);
  return (
    <CalendarScreen
      entry={entry}
      when={when}
      // The same right as for writing to everybody. Without it, only the people of a course.
      forAll={me.permissions.includes('platform.manage')}
      view={answer.ok ? { items: answer.data.items } : { problem: problemOf(answer) }}
    />
  );
});
