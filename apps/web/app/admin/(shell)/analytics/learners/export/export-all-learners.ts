import 'server-only';
import { AllLearnersFileQuery } from '@open-lms/contracts';
import { fetchAllLearnersCsv } from '../../../../../_api/progress';
import { csvAnswer, noFile } from '../../../../_guard/csv-answer';
import { paramsOf } from '../../../../_list/search-state';
import { countedOf } from '../../_screen/address';

const NOT_FOUND = 404;

/**
 * The learners of every course as a file; a failure is its status and no more. The address names a
 * team by the rule of the page and its totals. A filter it cannot read gives no file.
 */
export async function exportAllLearners(params: URLSearchParams): Promise<Response> {
  const query = AllLearnersFileQuery.safeParse({
    status: params.get('status') ?? undefined,
    unit: countedOf(paramsOf(params)).team ?? undefined,
  });
  return query.success
    ? csvAnswer(await fetchAllLearnersCsv(query.data), 'learners.csv')
    : noFile(NOT_FOUND);
}
