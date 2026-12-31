import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { currentTheme } from '../../_themes/current';
import { CourseCatalog } from '../../_themes/paper/CourseCatalog';
import { CATALOG_TITLE } from '../../_ui/routes';
import { enroll } from './actions';
import { loadCatalog } from './load';

export const generateMetadata = learnerTitle(CATALOG_TITLE);

export default learnerPage(async () => {
  const [result, { Panel, Notice }] = await Promise.all([loadCatalog(), currentTheme()]);
  if (!result.ok) {
    return learnerFailure(result.failure);
  }
  const { courses } = result.data;
  if (!courses.length) {
    return <Notice title={CATALOG_TITLE} text="No new courses are available." />;
  }
  return (
    <Panel>
      <CourseCatalog courses={courses} enroll={enroll} />
    </Panel>
  );
});
