import { COMPANY_HEADERS, type MyLmsList } from '@open-lms/contracts';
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
import { newLmsSetup } from '../../admin/setup/steps';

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

/** By the address only: two companies can have the same name. */
const at = (slug: string, { items }: MyLmsList): string | undefined =>
  items.find((lms) => lms.slug === slug)?.id;

/** Opens the company at that address if it is theirs, and makes it if not. */
async function openOrMake(wanted: WantedLms, me: Me): Promise<NextResponse> {
  const { organisationId: id } = me;
  // The API takes a change from someone with several LMSs only when it names the one it is from.
  const context = await askingAs({ [COMPANY_HEADERS.open]: id, [COMPANY_HEADERS.page]: id });
  const mine = await readMyLms(context);
  if (!mine.ok) {
    return sendTo(MY_LMS_PATH);
  }
  const theirs = at(wanted.slug, mine.data);
  if (theirs) {
    return open(theirs);
  }
  if (!mine.data.canCreate) {
    // Where nobody has a second LMS they just go home. Elsewhere that page says whom to ask.
    return mine.data.oneEach ? enter({ kind: 'ok', me }) : sendTo(NEW_LMS_PATH);
  }
  const made = await postNewLms({ name: wanted.name, slug: wanted.slug }, context);
  if (made.ok) {
    // It is named already, so setup goes on as after "New LMS".
    return enter(await whoIn({ open: made.data.id }), undefined, newLmsSetup);
  }
  // A reload or a second tab can have made it a moment ago.
  const now = made.failure.code === 'conflict' ? await readMyLms(context) : undefined;
  const justMade = now?.ok ? at(wanted.slug, now.data) : undefined;
  return justMade ? open(justMade) : afterFailure(wanted, made.failure);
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
