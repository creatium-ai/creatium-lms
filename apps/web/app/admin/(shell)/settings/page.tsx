import { redirect } from 'next/navigation';
import type { Me } from '../../../_api/me';
import { adminSectionPage, adminSectionTitle } from '../../_guard/admin-page';
import { mailSettingsFor } from '../../_guard/mail';
import { sectionPagesFor } from '../../_menu/access';
import { tabsWith } from '../../_menu/settings-tabs';
import { SettingsRows, SettingsStack, SettingsTop } from '../../_ui/settings';
import { rowStatesOf } from './_rows/states';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function showJobs(me: Me) {
  try {
    const answer = await mailSettingsFor(me);
    return answer.ok || answer.kind !== 'forbidden';
  } catch {
    return true;
  }
}

const section = 'settings';
export const generateMetadata = adminSectionTitle(section);

export default adminSectionPage(section, async (me, props: Props | undefined) => {
  const asked = (await props?.searchParams)?.tab;
  const pages = sectionPagesFor(me, section);
  const tabs = tabsWith(pages);
  const tab = tabs.find(({ key }) => key === asked)?.key ?? tabs[0]?.key ?? 'company';
  // Sign-in is a screen of its own, not a list.
  if (tab === 'sign-in') {
    return redirect('/admin/settings/sign-in');
  }
  const keys = pages.filter((page) => page.tab === tab).map(({ key }) => key);
  return (
    <SettingsStack>
      <SettingsTop current={tab} />
      <SettingsRows
        desktopApp={tab === 'company' && keys.includes('general')}
        tab={tab}
        states={rowStatesOf(keys)}
        serverAccess={keys.includes('jobs') ? showJobs(me) : undefined}
      />
    </SettingsStack>
  );
});
