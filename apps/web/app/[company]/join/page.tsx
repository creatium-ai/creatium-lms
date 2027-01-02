import { notFound, redirect } from 'next/navigation';
import type { JSX } from 'react';
import { companyAddresses, readCompany } from '../../_api/company';
import { companyBrand } from '../../_api/company-brand';
import { loadMe } from '../../_api/me';
import { JOIN } from '../../_join/copy';
import { JoinCompany } from '../../_join/JoinCompany';
import { CompanyMessage } from '../message';
import { ownAddress } from '../own-address';

interface PageProps {
  params: Promise<{ company: string }>;
}

export const metadata = { title: JOIN.title, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Where people with a work address join by themselves, once an admin has turned it on. */
export default async function JoinPage({ params }: PageProps): Promise<JSX.Element> {
  const company = ownAddress((await params).company);
  if (!companyAddresses()) {
    notFound();
  }
  const [found, who] = await Promise.all([readCompany(company), loadMe()]);
  if (!found.ok) {
    return found.failure.status === 404 ? notFound() : <CompanyMessage kind="unreachable" />;
  }
  // Without it, or with an account already, the company's own page says what to do.
  if (!found.data.joining || who.kind !== 'signed_out') {
    redirect(`/${company}`);
  }
  return <JoinCompany company={company} brand={companyBrand(company, found.data)} />;
}
