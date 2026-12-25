import { adminData } from '../../../../_guard/admin-data';
import { noFile } from '../../../../_guard/csv-answer';
import { exportLearners } from './export-learners';

export const dynamic = 'force-dynamic';

const FORBIDDEN = 403;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, { params }: RouteContext): Promise<Response> {
  const { id } = await params;
  const answer = adminData(
    'analytics',
    (query) => exportLearners(id, query),
    () => noFile(FORBIDDEN),
  );
  return answer(request);
}
