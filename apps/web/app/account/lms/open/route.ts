import type { NextRequest } from 'next/server';
import { readMyLms } from '../../../_api/my-lms';
import { sendTo } from '../../../_auth/answers';
import { enter, whoIn } from '../../../_lms/enter';
import { MY_LMS_PATH, OPEN_SETUP } from '../../../_lms/paths';
import { NEW_LMS_SETUP } from '../../../admin/setup/steps';

/**
 * Opens one of the account's own LMSs. A plain address, so another site can send a person here:
 * all it can do is open an LMS they belong to, and pages of the one before refuse to go on.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const asked = request.nextUrl.searchParams;
  const [id, address] = [asked.get('id'), asked.get('address')];
  const [setup, isNew] = OPEN_SETUP;
  const adminPath = asked.get(setup) === isNew ? NEW_LMS_SETUP : undefined;
  const mine = await readMyLms();
  const lms =
    mine.ok && mine.data.items.find((one) => (id === null ? one.slug === address : one.id === id));
  return lms ? enter(await whoIn({ open: lms.id }), adminPath) : sendTo(MY_LMS_PATH);
}
