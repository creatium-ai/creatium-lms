import { notFound } from 'next/navigation';
import { readCompany } from '../../_api/company';
import { companyBrand } from '../../_api/company-brand';
import { SIGN_IN_PATH } from '../../_auth/session';
import { OrganizationIcon } from '../../_brand/TabIcon';
import { ENTRY_COPY } from '../../admin/_entry/copy';
import { CompanyMessage } from '../message';
import { JoinForm } from './JoinForm';

export const metadata = { title: ENTRY_COPY.join };

export default async function JoinPage({ params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const result = await readCompany(company);
  if (!result.ok && result.failure.status !== 404) {
    return <CompanyMessage kind="unreachable" />;
  }
  if (!result.ok || !result.data.joinByDomain) {
    notFound();
  }
  const brand = companyBrand(company, result.data);
  return (
    <>
      <OrganizationIcon icon={brand.icon ?? null} logo={brand.picture} />
      <JoinForm key={company} brand={brand} company={company} signInPath={SIGN_IN_PATH} />
    </>
  );
}
