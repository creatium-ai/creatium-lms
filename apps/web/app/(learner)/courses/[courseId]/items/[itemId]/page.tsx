import { TermsFrom } from '../../../../../_page/GlossaryMarks';
import { ItemView } from '../../../../_course/ItemView';
import { placeOf } from '../../../../_course/outline-model';
import { readOutlineOnce } from '../../../../_course/read';
import { PATHS } from '../../../../_course/refused';
import { refusedOrElsewhere } from '../../../../_course/refused-or-elsewhere';
import { loadMyGlossary } from '../../../../_glossary/load';
import { learnerPage, learnerTitle } from '../../../../_guard/learner-page';
import { currentTheme } from '../../../../_themes/current';

interface Props {
  params: Promise<{ courseId: string; itemId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const UNNAMED = 'Course';

export const generateMetadata = learnerTitle<Props>(async ({ params }) => {
  const { courseId, itemId } = await params;
  const result = await readOutlineOnce(courseId);
  return result.ok ? (placeOf(result.data, itemId)?.item.title ?? result.data.title) : UNNAMED;
});

// The page only reads. An item starts, and completes, on what the learner does on it.
export default learnerPage<Props>(async ({ me }, { params, searchParams }) => {
  const { courseId, itemId } = await params;
  const [result, glossary] = await Promise.all([
    readOutlineOnce(courseId),
    loadMyGlossary(courseId),
  ]);
  if (!result.ok) {
    return refusedOrElsewhere(result.failure, me, courseId, itemId);
  }
  const openFailed = (await searchParams).open === 'failed';
  const { Panel } = await currentTheme();
  return (
    <Panel>
      <TermsFrom terms={glossary?.terms ?? []}>
        <ItemView
          key={itemId}
          outline={result.data}
          itemId={itemId}
          paths={PATHS}
          openFailed={openFailed}
        />
      </TermsFrom>
    </Panel>
  );
});
