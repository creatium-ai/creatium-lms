import { fetchMyData } from '../../../_api/data-export';
import { learnerZip } from '../../learner-route';

export const GET = learnerZip(() => fetchMyData());
