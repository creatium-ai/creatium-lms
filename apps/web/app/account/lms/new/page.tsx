import { cookies } from 'next/headers';
import { signInSettings } from '../../../_auth/settings';
import { MY_LMS_PATH, NEW_LMS_TITLE } from '../../../_lms/paths';
import { refusedIn } from '../../../_lms/wanted-lms';
import { MessageCard } from '../../../admin/_ui/StateCard';
import { COPY, PROBLEMS } from '../copy';
import { Frame } from '../Frame';
import { NewLmsForm } from '../NewLmsForm';
import { accountPage } from '../state';

export const metadata = { title: NEW_LMS_TITLE };
export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, unknown>>;
}

export default async function NewLmsPage({ searchParams }: PageProps) {
  const refused = refusedIn(await cookies(), await searchParams);
  const why = refused?.why;
  const body = why === 'full' || why === 'account_limit' ? PROBLEMS[why] : COPY.notAllowedBody;
  const host = new URL(signInSettings()?.webUrl ?? 'http://localhost').host;
  return accountPage(({ mine, look, brand }) => (
    <Frame look={look} brand={brand} back={MY_LMS_PATH} title={NEW_LMS_TITLE}>
      {mine.canCreate ? (
        <NewLmsForm host={host} refused={refused} />
      ) : (
        <MessageCard icon="shield" title={COPY.notAllowed} body={body} />
      )}
    </Frame>
  ));
}
