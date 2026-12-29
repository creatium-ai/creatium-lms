import type { Me } from '../../../../_api/me';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { PageRefused } from '../../../_ui/pages';
import { AssignScreen } from '../_assign-file/AssignScreen';
import { ASSIGN_TITLE } from '../_copy/assign-file';
import { abilitiesOf } from '../_course/abilities';

// The menu entry asks for making courses; assigning them needs more, so this page checks that itself.
const mayAssign = (me: Me): boolean => abilitiesOf(me.permissions).enrol;

export const generateMetadata = adminTitle('courses', { name: ASSIGN_TITLE, mayOpen: mayAssign });

export default adminPage('courses', ({ me }) =>
  mayAssign(me) ? <AssignScreen /> : <PageRefused label="Assigning courses" />,
);
