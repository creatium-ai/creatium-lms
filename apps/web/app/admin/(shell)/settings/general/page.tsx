import { loadMyLanguage } from '../../../../_api/my-language';
import { fetchSetup } from '../../../../_api/setup';
import { hasLanguages, offeredLanguages } from '../../../../_language/page-language';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { SettingsStack } from '../../../_ui/settings';
import { LanguageCard, LanguageNotRead } from './_language/LanguageCard';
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

export default adminPage('general', async ({ me, entry }) => {
  const [setup, language] = await Promise.all([fetchSetup(), languageCard()]);
  if (!setup.ok) {
    return <GeneralProblem entry={entry} problem={problemOf(setup)} />;
  }
  const screen = (
    <GeneralScreen entry={entry} organisationId={me.organisationId} setup={setup.data} />
  );
  return language === null ? (
    screen
  ) : (
    <SettingsStack>
      {screen}
      {language}
    </SettingsStack>
  );
});
