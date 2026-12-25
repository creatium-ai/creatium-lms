import { countFrame, googleAnalyticsId } from '../../../_site/analytics';
import { GET as missing } from '../[...file]/route';

export const dynamic = 'force-dynamic';

/** The hidden frame that counts a visit. There is none unless the install turned it on. */
export function GET(): Response {
  const id = googleAnalyticsId();
  return id === null ? missing() : countFrame(id);
}
