import { fetchPersonData } from '../../../../_api/data-export';
import { adminZip } from '../../../admin-route';

export const GET = adminZip<{ id: string }>(({ id }) => fetchPersonData(id));
