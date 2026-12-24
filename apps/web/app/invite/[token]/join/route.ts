import { InviteOpenParams } from '@open-lms/contracts';
import { sendTo } from '../../../_auth/answers';
import { enter, whoIn } from '../../../_lms/enter';
import { REFUSED } from '../../_ui/copy';

/**
 * Where sign-in comes back to from an invite. The API ties the invite to the account when both the
 * link and the account's proven email are right, and answers for that LMS. Otherwise the person
 * goes on into the one they have, or reads that the invite is not for their account.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const given = InviteOpenParams.safeParse(await params);
  if (!given.success) {
    return sendTo('/');
  }
  const { token } = given.data;
  const who = await whoIn({ invite: token });
  if (who.kind === 'invite_not_accepted') {
    return sendTo(`/invite/${token}?${REFUSED}=1`);
  }
  return who.kind === 'signed_out' ? sendTo(`/invite/${token}`) : enter(who);
}
