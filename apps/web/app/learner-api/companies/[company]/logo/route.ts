import { readCompanyPicture } from '../../../../_api/company';
import { learnerPicture } from '../../../learner-route';

export const GET = learnerPicture<{ company: string }>(
  ({ company }) => readCompanyPicture(company, 'logo'),
  { anySite: true },
);
