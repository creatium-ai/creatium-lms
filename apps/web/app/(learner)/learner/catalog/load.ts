import 'server-only';
import { fetchCatalog } from '../../../_api/course-catalog';
import { usesSample } from '../../_home/uses-sample';

export async function loadCatalog() {
  return usesSample()
    ? { ok: true as const, data: { available: false, courses: [] } }
    : fetchCatalog();
}
