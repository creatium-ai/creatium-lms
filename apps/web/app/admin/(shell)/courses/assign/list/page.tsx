import type { Me } from '../../../../../_api/me';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { PageRefused } from '../../../../_ui/pages';
import { LIST_TITLE } from '../../_copy/enrolment-list';
import { abilitiesOf } from '../../_course/abilities';
import { ListScreen } from '../../_enrolment-list/ListScreen';

// As on the page for a spreadsheet: the menu entry asks for less than this needs.
const mayEnrol = (me: Me): boolean => abilitiesOf(me.permissions).enrol;

export const generateMetadata = adminTitle('courses', { name: LIST_TITLE, mayOpen: mayEnrol });

export default adminPage('courses', ({ me }) =>
  mayEnrol(me) ? <ListScreen /> : <PageRefused label="Updating who has a course" />,
);
