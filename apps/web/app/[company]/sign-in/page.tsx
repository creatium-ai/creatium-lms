import { toOwnAddress } from '../own-address';

interface PageProps {
  params: Promise<{ company: string }>;
}

/** People type this one from habit. A company signs in at its own address. */
export default async function CompanySignInPage({ params }: PageProps): Promise<never> {
  return toOwnAddress((await params).company);
}
