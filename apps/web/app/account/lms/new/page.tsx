import { signInSettings } from '../../../_auth/settings';
import { MY_LMS_PATH, NEW_LMS_TITLE } from '../../../_lms/paths';
import { MessageCard } from '../../../admin/_ui/StateCard';
import { COPY } from '../copy';
import { Frame } from '../Frame';
import { NewLmsForm } from '../NewLmsForm';
import { accountPage } from '../state';

export const metadata = { title: NEW_LMS_TITLE };
export const dynamic = 'force-dynamic';

export default async function NewLmsPage() {
  const host = new URL(signInSettings()?.webUrl ?? 'http://localhost').host;
  return accountPage(({ mine, look, brand }) => (
    <Frame look={look} brand={brand} back={MY_LMS_PATH} title={NEW_LMS_TITLE}>
      {mine.canCreate ? (
        <NewLmsForm host={host} />
      ) : (
        <MessageCard icon="shield" title={COPY.notAllowed} body={COPY.notAllowedBody} />
      )}
    </Frame>
  ));
}
