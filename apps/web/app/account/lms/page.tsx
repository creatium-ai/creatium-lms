import { MY_LMS_TITLE } from '../../_lms/paths';
import { rowsOf } from '../../_lms/rows';
import { MyLmsScreen } from './MyLmsScreen';
import { accountPage } from './state';

export const metadata = { title: MY_LMS_TITLE };
export const dynamic = 'force-dynamic';

export default async function MyLmsPage() {
  return accountPage(({ mine, look, back, brand }) => (
    <MyLmsScreen
      look={look}
      brand={brand}
      back={back}
      items={rowsOf(mine.items)}
      canCreate={mine.canCreate}
    />
  ));
}
