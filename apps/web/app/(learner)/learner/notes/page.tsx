import { readMyNotes } from '../../../_api/my-notes';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { AllNotes } from '../../_notes/AllNotes';
import { NOTES_COPY } from '../../_notes/copy';

export const generateMetadata = learnerTitle(NOTES_COPY.all);

export default learnerPage(async () => {
  const result = await readMyNotes();
  return result.ok ? <AllNotes first={result.data.items} /> : learnerFailure(result.failure);
});
