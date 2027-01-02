import 'server-only';
import { fetchGlossary } from '../../../../_api/course-glossary';
import { RetryButton } from '../../../_ui/StateActions';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import {
  addTermAction,
  declineTermAction,
  letSuggestAction,
  removeTermAction,
  saveTermAction,
} from './actions';
import { GLOSSARY_COPY as C } from './copy';
import { GlossaryCard } from './GlossaryCard';

const calls = {
  letSuggest: letSuggestAction,
  add: addTermAction,
  save: saveTermAction,
  decline: declineTermAction,
  remove: removeTermAction,
};
export type GlossaryCalls = typeof calls;

/** The glossary in a course's Details, for someone who may change the course. */
export async function loadGlossaryCard(courseId: string) {
  const result = await fetchGlossary(courseId);
  if (result.ok) {
    return <GlossaryCard key={courseId} {...{ courseId, calls }} glossary={result.data} />;
  }
  return result.kind === 'forbidden' || result.kind === 'not_found' ? null : (
    <PanelCard>
      <Head>
        <CardTitle>{C.title}</CardTitle>
      </Head>
      <p role="alert">{C.unread}</p>
      <RetryButton statusAlign="start" />
    </PanelCard>
  );
}
