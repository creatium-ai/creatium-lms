import { CATALOG_PATH } from '../../(learner)/_ui/routes';
import CompanyPage from '../page';

export { generateMetadata } from '../page';

export default function CompanyCatalog({ params }: { params: Promise<{ company: string }> }) {
  return CompanyPage({ params, searchParams: Promise.resolve({ to: CATALOG_PATH }) });
}
