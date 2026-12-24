import { readCompanyLogo } from '../../../../_api/company';
import { learnerPicture } from '../../../learner-route';

export async function GET(request: Request, { params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  return learnerPicture(() => readCompanyLogo(company))(request);
}
