import { fetchBackups, fetchBackupSettings } from '../../../../_api/course-backups';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { loadPage } from '../../../_list/load-page';
import { problemOf } from '../../../_list/problem';
import type { AddressParams } from '../../../_list/search-state';
import { downloadRefusal, filesQuery, filesSearchRefused, parseFilesState } from './_paths';
import { CourseFilesScreen } from './_screen/CourseFilesScreen';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('course-files');

export default adminPage('course-files', async ({ me, entry }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const [settings, view] = await Promise.all([
    fetchBackupSettings(),
    loadPage(parseFilesState(params), (state) => fetchBackups(filesQuery(state))),
  ]);
  return (
    <CourseFilesScreen
      entry={entry}
      settings={settings.ok ? settings.data : problemOf(settings)}
      view={view}
      refusedSearch={filesSearchRefused(params)}
      notDownloaded={downloadRefusal(params)}
      mayTake={me.permissions.includes('courses.manage')}
    />
  );
});
