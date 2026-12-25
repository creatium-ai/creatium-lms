import type { JSX } from 'react';
import { inviteMetadata, invitePage } from '../invite-page';
import { REFUSED } from '../_ui/copy';

export const metadata = inviteMetadata;
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ token?: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function InvitePage({
  params,
  searchParams,
}: PageProps): Promise<JSX.Element> {
  const { token = '' } = await params;
  const refused = (await searchParams)?.[REFUSED] === '1';
  return invitePage(token, { refused });
}
