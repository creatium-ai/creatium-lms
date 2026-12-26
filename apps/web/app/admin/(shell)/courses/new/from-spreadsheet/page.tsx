import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { SPREADSHEET_TITLE } from '../../_copy/spreadsheet';
import { SpreadsheetScreen } from '../../_spreadsheet/SpreadsheetScreen';

export const generateMetadata = adminTitle('courses', { name: SPREADSHEET_TITLE });

export default adminPage('courses', () => <SpreadsheetScreen />);
