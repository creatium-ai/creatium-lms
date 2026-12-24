import { redirect } from 'next/navigation';
import { adminSectionPage, adminSectionTitle } from '../../_guard/admin-page';
import { mayOpenEmail } from '../../_guard/mail';
import { sectionPagesFor } from '../../_menu/access';
import { ADMIN_MENU } from '../../_menu/menu';
import { tabsWith } from '../../_menu/settings-tabs';
import { SettingsRows, SettingsStack, SettingsTop } from '../../_ui/settings';
import { rowStatesOf } from './_rows/states';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = adminSectionTitle('settings');

export default adminSectionPage('settings', async (me, props: Props | undefined) => {
  const asked = (await props?.searchParams)?.tab;
  const pages = sectionPagesFor(me, 'settings', ADMIN_MENU, await mayOpenEmail(me));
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
      <SettingsRows tab={tab} states={rowStatesOf(keys)} />
    </SettingsStack>
  );
});
