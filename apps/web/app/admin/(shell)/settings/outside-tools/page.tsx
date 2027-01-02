import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { ToolsScreen } from './_screen/ToolsScreen';
import { loadShared } from './_shared/load';
import { SharedCard } from './_shared/SharedCard';
import { loadTools } from './_state/load';

export const generateMetadata = adminTitle('outside-tools');

export default adminPage('outside-tools', async ({ me, entry }) => {
  const [view, shared] = await Promise.all([loadTools(), loadShared()]);
  return (
    <ToolsScreen
      entry={entry}
      view={view}
      canMakeCourse={me.permissions.includes('courses.manage')}
    >
      {view.kind === 'off' ? null : <SharedCard view={shared} path={entry.path} />}
    </ToolsScreen>
  );
});
