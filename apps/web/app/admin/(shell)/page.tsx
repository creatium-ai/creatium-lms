import { loadBrand } from '../../_api/brand';
import type { Me } from '../../_api/me';
import { PhoneCode } from '../../_phone/Code';
import { phoneAddress } from '../../_phone/home';
import { learnersLink } from '../../_lms/learners-link';
import { forLms } from '../../_lms/page-param';
import { adminPage, adminTitle } from '../_guard/admin-page';
import { needsSetup, openSetupFirst } from '../_guard/open-setup';
import { recentActivityFor } from '../_guard/recent-activity';
import { HomeInShell } from '../_ui/home';
import { loadAsked } from './courses/_joining/load-asked';
import { loadHomeCourses, loadHomeResults, type HomeCourse } from './courses/_list/load';
import { loadTakesPackages } from './courses/_package/load-status';
import { PackagesStatus } from './courses/_package/PackagesStatus';

export const generateMetadata = adminTitle('overview');

const READ_PROGRESS = 'progress.read';
const MANAGE_COURSES = 'courses.manage';

const readsTeams = ({ unitRoles = [] }: Me): boolean =>
  unitRoles.some((held) => held.permissions.includes(READ_PROGRESS));

/** Those who bring people in or make their courses give them the link. */
const givesTheLink = ({ permissions }: Me): boolean =>
  permissions.includes('people.manage') || permissions.includes(MANAGE_COURSES);

/**
 * Courses to manage, or only their results; undefined for a person who may see neither. A manager
 * of some teams gets the courses their people have, with how far those people are.
 */
async function coursesFor(me: Me): Promise<HomeCourse[] | null | undefined> {
  const readsProgress = me.permissions.includes(READ_PROGRESS);
  if (me.permissions.includes(MANAGE_COURSES)) {
    return loadHomeCourses(readsProgress);
  }
  return readsProgress || readsTeams(me) ? loadHomeResults() : undefined;
}

export default adminPage('overview', async ({ me, name }) => {
  // The layout asks this too, but Next.js keeps the layout when someone comes from another page.
  await openSetupFirst(me);
  const activity = recentActivityFor(me);
  const asked = loadAsked(me);
  // Like recent activity, an optional notice must never hold up the rest of Home.
  const setup = me.permissions.includes('platform.manage') ? { needed: needsSetup() } : null;
  const [courses, { adminHome }, takesPackages, link] = await Promise.all([
    coursesFor(me),
    loadBrand(),
    me.permissions.includes(MANAGE_COURSES) ? loadTakesPackages() : true,
    givesTheLink(me) ? learnersLink() : null,
  ]);
  const phone = phoneAddress(link);
  return (
    <PackagesStatus takesPackages={takesPackages}>
      <HomeInShell
        name={name}
        courses={courses}
        ofTeams={!me.permissions.includes(READ_PROGRESS)}
        activity={activity}
        setup={setup}
        asked={asked}
        learnersLink={link}
        phoneCode={phone && <PhoneCode address={phone} />}
        photo={adminHome && forLms(adminHome, me.organisationId)}
        canChangePhoto={me.permissions.includes('org.manage')}
      />
    </PackagesStatus>
  );
});
