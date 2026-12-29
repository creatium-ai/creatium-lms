import { redirect } from 'next/navigation';

interface PageProps {
  params: Promise<{ company: string }>;
}

/** People type this one from habit. A company signs in at its own address. */
export default async function CompanySignInPage({ params }: PageProps): Promise<never> {
  // Encoded, so that a name with a slash in it never leads to another site.
  redirect(`/${encodeURIComponent((await params).company)}`);
}
