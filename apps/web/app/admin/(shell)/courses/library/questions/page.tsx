import type { AddressParams } from '../../../../_list/search-state';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { loadQuestions } from '../../_questions/load';
import { parseQuestionState, questionSearchRefused } from '../../_questions/question-state';
import { QuestionsScreen } from '../../_questions/QuestionsScreen';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('library');

export default adminPage('library', async (_, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const view = await loadQuestions(parseQuestionState(params));
  return <QuestionsScreen view={view} refusedSearch={questionSearchRefused(params)} />;
});
