import { fetchRequestSettings } from '../../../../_api/course-requests';
import { loadMyLanguage } from '../../../../_api/my-language';
import { fetchSetup } from '../../../../_api/setup';
import { hasLanguages, offeredLanguages } from '../../../../_language/page-language';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { LanguageCard, LanguageNotRead } from './_language/LanguageCard';
import { RequestsCard } from './_requests/RequestsCard';
import { GeneralProblem, GeneralScreen } from './GeneralScreen';

export const generateMetadata = adminTitle('general');

/** Only where the install has more than one language. */
async function languageCard() {
  if (!hasLanguages()) {
    return null;
  }
  const saved = await loadMyLanguage();
  return saved.ok ? (
    <LanguageCard offered={offeredLanguages()} company={saved.data.company} />
  ) : (
    <LanguageNotRead />
  );
}

/** Who answers the requests for a course. */
async function requestsCard() {
  const saved = await fetchRequestSettings();
  return <RequestsCard saved={saved.ok ? saved.data.managersAnswer : null} />;
}

export default adminPage('general', async ({ me, entry }) => {
  const [setup, requests, language] = await Promise.all([
    fetchSetup(),
    requestsCard(),
    languageCard(),
  ]);
  return setup.ok ? (
    <GeneralScreen entry={entry} organisationId={me.organisationId} setup={setup.data}>
      {requests}
      {language}
    </GeneralScreen>
  ) : (
    <GeneralProblem entry={entry} problem={problemOf(setup)} />
  );
});
