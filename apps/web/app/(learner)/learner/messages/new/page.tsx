import { messagePeople, messagePlaces } from '../../../../_api/messages';
import { learnerFailure, learnerPage, learnerTitle } from '../../../_guard/learner-page';
import { NEW } from '../words';
import { People } from './People';
import { Places } from './Places';
import { placeOf, type Asked } from './place';

interface Props {
  searchParams: Promise<Asked>;
}

export const generateMetadata = learnerTitle<Props>(() => Promise.resolve(NEW));

// Nobody is found in the whole company: first a course or the team, then the people there.
export default learnerPage<Props>(async (_who, { searchParams }) => {
  const asked = placeOf(await searchParams);
  const places = await messagePlaces();
  if (!places.ok) {
    return learnerFailure(places.failure);
  }
  if (!asked) {
    return <Places places={places.data} />;
  }
  const { courseId, search } = asked;
  const people = await messagePeople({ courseId, search });
  const course = places.data.courses.find(({ id }) => id === courseId);
  return people.ok ? (
    <People title={course?.title ?? 'My team'} asked={asked} found={people.data} />
  ) : (
    learnerFailure(people.failure)
  );
});
