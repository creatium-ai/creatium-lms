import { notFound, redirect } from 'next/navigation';
import { companyAddresses } from '../../../_api/company';
import { loadMe } from '../../../_api/me';
import { desktopLink } from '../../../_desktop/links';
import CompanyPage from '../../page';

export { generateMetadata } from '../../page';

interface Props {
  params: Promise<{ company: string; desktop: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// All the company sign-in forms return to this page by its path alone.
export default async function DesktopSignIn({ params, searchParams }: Props) {
  const { company, desktop } = await params;
  const link = desktopLink(company, desktop);
  if (!companyAddresses() || !link) {
    notFound();
  }
  if (Object.keys(await searchParams).length) {
    redirect(link.signIn);
  }
  const who = await loadMe();
  if (who.kind === 'ok') {
    redirect(link.open);
  }
  return CompanyPage({ params });
}
