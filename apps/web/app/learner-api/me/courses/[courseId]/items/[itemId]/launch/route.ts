import { ItemLaunchQuery } from '@open-lms/contracts';
import { launchItem } from '../../../../../../../_api/learning';
import { learnerRoute } from '../../../../../../learner-route';

/** What is not one of the places is left out: the API then opens it as before. */
const askedOf = ({ url }: Request): ItemLaunchQuery =>
  ItemLaunchQuery.safeParse(Object.fromEntries(new URL(url).searchParams)).data ?? {};

export const POST = learnerRoute<unknown, { courseId: string; itemId: string }>(
  ({ params }, request) => launchItem(params.courseId, params.itemId, askedOf(request)),
);
