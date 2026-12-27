import { downloadTest } from '../../../../../../_desktop/staging';
import { adminData } from '../../../../../_guard/admin-data';

export const dynamic = 'force-dynamic';

export const GET = adminData('general', downloadTest, () => new Response(null, { status: 403 }));
