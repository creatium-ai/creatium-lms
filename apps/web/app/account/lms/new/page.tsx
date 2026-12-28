import { cookies } from 'next/headers';
import { installTheme } from '../../../(learner)/_themes';
import { signInSettings } from '../../../_auth/settings';
import { MY_LMS_PATH, NEW_LMS_TITLE } from '../../../_lms/paths';
import { refusedIn } from '../../../_lms/wanted-lms';
import { MessageCard } from '../../../admin/_ui/StateCard';
import { photoOfTheme } from '../../../admin/setup/picture';
import { COPY, PROBLEMS, whyNotMade } from '../copy';
import { Frame } from '../Frame';
import { NewLmsWizard } from '../NewLmsWizard';
import { accountPage } from '../state';

export const metadata = { title: NEW_LMS_TITLE };
export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, unknown>>;
}

export default async function NewLmsPage({ searchParams }: PageProps) {
  const refused = refusedIn(await cookies(), await searchParams);
  const why = refused?.why;
  const host = new URL(signInSettings()?.webUrl ?? 'http://localhost').host;
  return accountPage(({ me, mine, look, brand }) => {
    const name = me.displayName?.trim();
    const body = why === 'full' || why === 'account_limit' ? PROBLEMS[why] : whyNotMade(mine);
    return mine.canCreate ? (
      <NewLmsWizard
        product={brand}
        host={host}
        refused={refused}
        person={name || me.email}
        firstName={name?.split(/\s+/)[0] || null}
        standard={photoOfTheme(installTheme())}
      />
    ) : (
      <Frame look={look} brand={brand} back={MY_LMS_PATH} title={NEW_LMS_TITLE}>
        <MessageCard icon="shield" title={COPY.notAllowed} body={body} />
      </Frame>
    );
  });
}
