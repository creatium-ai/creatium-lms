import { CompanySlug } from '@open-lms/contracts';
import { notFound, redirect } from 'next/navigation';

interface PageProps {
  params: Promise<{ company: string }>;
}

/** People type this one from habit. A company signs in at its own address. */
export default async function CompanySignInPage({ params }: PageProps): Promise<never> {
  // No company has such a name, so it never leads to another site or to a page of the LMS itself.
  const company = CompanySlug.safeParse((await params).company.toLowerCase());
  if (!company.success) {
    notFound();
  }
  redirect(`/${company.data}`);
}
