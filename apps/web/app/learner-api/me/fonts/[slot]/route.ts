import { readFontFile } from '../../../../_api/brand-fonts';
import { learnerFont } from '../../../learner-route';

export const GET = learnerFont(readFontFile);
