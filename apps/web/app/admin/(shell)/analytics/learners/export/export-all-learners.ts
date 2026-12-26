import 'server-only';
import { AllLearnersFileQuery } from '@open-lms/contracts';
import { fetchAllLearnersCsv } from '../../../../../_api/progress';
import { csvAnswer, noFile } from '../../../../_guard/csv-answer';

const NOT_FOUND = 404;

/**
 * The learners of every course as a file; a failure is its status and no more. An address with a
 * team or a filter it cannot read gives none, for without them the file would hold more people.
 */
export async function exportAllLearners(params: URLSearchParams): Promise<Response> {
  const query = AllLearnersFileQuery.safeParse({
    status: params.get('status') ?? undefined,
    unit: params.get('team') ?? undefined,
  });
  return query.success
    ? csvAnswer(await fetchAllLearnersCsv(query.data), 'learners.csv')
    : noFile(NOT_FOUND);
}
