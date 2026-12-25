import type { JSX } from 'react';
import { inviteMetadata, invitePage } from '../../../invite/invite-page';

export const metadata = inviteMetadata;
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ company: string; token: string }>;
}

/** An invite at the company's own address. It opens all the same where companies have none. */
export default async function CompanyInvitePage({ params }: PageProps): Promise<JSX.Element> {
  const { company, token } = await params;
  return invitePage(token, { address: company });
}
