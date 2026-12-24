import { COMPANY_HEADERS } from '@open-lms/contracts';
import type { NextRequest, NextResponse } from 'next/server';
import type { ApiFailure } from '../../_api/call';
import type { Me } from '../../_api/me';
import { postNewLms, readMyLms } from '../../_api/my-lms';
import { sendTo } from '../../_auth/answers';
import { askingAs, enter, whoIn } from '../../_lms/enter';
import { openLmsIn } from '../../_lms/open-cookie';
import { MY_LMS_PATH, NEW_LMS_PATH } from '../../_lms/paths';
import {
  forgetWanted,
  keepRefused,
  REFUSED_LMS_PATH,
  wantedIn,
  type WantedLms,
} from '../../_lms/wanted-lms';
import { problemOf } from '../../account/lms/copy';
import { SITE_SIGN_IN_PATH } from '../../admin/_entry/copy';

const plain = (text: string): string => text.trim().toLowerCase();
const open = async (id: string): Promise<NextResponse> => enter(await whoIn({ open: id }));

/** Back to the form, with what they typed and the reason. */
function afterFailure({ name, slug }: WantedLms, failure: ApiFailure): NextResponse {
  const why = problemOf(failure);
  if (why === 'unknown') {
    // It may have been made all the same, and the list shows whether it was.
    return sendTo(MY_LMS_PATH);
  }
  const response = sendTo(REFUSED_LMS_PATH);
  keepRefused(response.cookies, { name, slug, why });
  return response;
}

/** Opens the company by that name if it is theirs, and makes it if not. */
async function openOrMake(wanted: WantedLms, { organisationId: id }: Me): Promise<NextResponse> {
  // The API takes a change from someone with several LMSs only when it names the one it is from.
  const context = await askingAs({ [COMPANY_HEADERS.open]: id, [COMPANY_HEADERS.page]: id });
  const mine = await readMyLms(context);
  if (!mine.ok) {
    return sendTo(MY_LMS_PATH);
  }
  const { items, canCreate } = mine.data;
  const theirs = items.find(
    ({ name, slug }) => slug === wanted.slug || plain(name) === plain(wanted.name),
  );
  if (theirs) {
    return open(theirs.id);
  }
  if (!canCreate) {
    // That page says so, and whom to ask.
    return sendTo(NEW_LMS_PATH);
  }
  const made = await postNewLms({ name: wanted.name, slug: wanted.slug }, context);
  return made.ok ? open(made.data.id) : afterFailure(wanted, made.failure);
}

/**
 * Where someone who had an account already comes back to after the sign-up page signed them in.
 * The API decides whether they may have another company, by the same rules as "New LMS".
 */
export async function GET(request: NextRequest): Promise<Response> {
  const wanted = wantedIn(request.cookies);
  if (!wanted) {
    return sendTo(SITE_SIGN_IN_PATH);
  }
  const who = await whoIn({ open: openLmsIn(request.cookies) });
  if (who.kind !== 'ok') {
    // Their home says what is wrong, or asks to sign in.
    return sendTo(SITE_SIGN_IN_PATH);
  }
  // Signed in as somebody else in the end: nothing is made in their name without asking.
  const same = plain(who.me.email) === plain(wanted.email);
  const response = same ? await openOrMake(wanted, who.me) : sendTo(MY_LMS_PATH);
  forgetWanted(response.cookies);
  return response;
}
