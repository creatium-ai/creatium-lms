import { readMyCaptions } from '../../../../../../_api/video-captions';
import { learnerCaptions } from '../../../../../learner-route';

export const GET = learnerCaptions<{ videoId: string; language: string }>(readMyCaptions);
