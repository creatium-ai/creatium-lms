import { InviteOpenParams } from '@open-lms/contracts';
import type { NextRequest } from 'next/server';
import { sendTo } from '../../../_auth/answers';
import { enter, whoIn } from '../../../_lms/enter';
import { agreedTo, forgetInvite } from '../../../_lms/invite-consent';
import { openLmsIn } from '../../../_lms/open-cookie';
import { REFUSED } from '../../_ui/copy';

/**
 * Where sign-in comes back to from an invite. Joining needs the button on the page of the invite:
 * a plain link to here only leads to that page. The API ties the invite to the account when both
 * the link and the account's proven email are right, and answers for that LMS. Otherwise the
 * person reads that it is not for their account, and the LMS they had open stays open.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const given = InviteOpenParams.safeParse(await params);
  if (!given.success) {
    return sendTo('/');
  }
  const { token } = given.data;
  const page = `/invite/${token}`;
  if (!agreedTo(request.cookies, token)) {
    return sendTo(page);
  }
  const who = await whoIn({ invite: token, open: openLmsIn(request.cookies) });
  if (who.kind === 'signed_out') {
    return sendTo(page);
  }
  const response = who.kind === 'invite_not_accepted' ? sendTo(`${page}?${REFUSED}=1`) : enter(who);
  forgetInvite(response.cookies);
  return response;
}
