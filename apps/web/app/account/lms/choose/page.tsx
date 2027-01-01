import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { homeOf } from '../../../_api/home';
import { loadMe } from '../../../_api/me';
import { readMyLms } from '../../../_api/my-lms';
import { pageTexts } from '../../../_language/page-language';
import { wantedHome } from '../../../_lms/after-sign-in';
import { openLmsIn } from '../../../_lms/open-cookie';
import { CHOOSE_WORDS, ROLE_WORDS } from '../../../_lms/words';
import { rowsOf } from '../../../_lms/rows';
import { entryBrand } from '../../../admin/_entry/state-screen';
import { ChooseLms } from './ChooseLms';

export const generateMetadata = async () => ({ title: (await pageTexts(CHOOSE_WORDS)).title });
export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, unknown>>;
}

/** Right after sign-in at a shared address. With one LMS, or no answer, there is no choice. */
export default async function ChooseLmsPage({ searchParams }: PageProps): Promise<ReactNode> {
  const who = await loadMe();
  const mine = who.kind === 'ok' && who.me.manyLms ? await readMyLms() : null;
  const home = wantedHome(await searchParams);
  if (!mine?.ok || mine.data.items.length < 2) {
    redirect(home ?? homeOf(who));
  }
  const { items, canCreate } = mine.data;
  return (
    <ChooseLms
      brand={entryBrand()}
      items={rowsOf(items, await pageTexts(ROLE_WORDS))}
      last={openLmsIn(await cookies())}
      to={home}
      canCreate={canCreate}
    />
  );
}
