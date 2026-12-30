import { brandOf } from '../../../(learner)/_home/brand';
import { installTheme, THEMES } from '../../../(learner)/_themes';
import { readBrandToEdit, viewFor } from '../../../_api/brand';
import { companyAddresses } from '../../../_api/company';
import { DEFAULT_ICON } from '../../../_brand/default-icon';
import { adminPage, adminTitle } from '../../_guard/admin-page';
import { problemOf } from '../../_list/problem';
import { BrandProblem } from './_screen/BrandProblem';
import { BrandScreen } from './_screen/BrandScreen';

export const generateMetadata = adminTitle('brand');

export default adminPage('brand', async ({ entry, me }) => {
  const brand = await readBrandToEdit();
  // Never the standard look here: publishing from it would overwrite the saved one.
  return brand.ok ? (
    <BrandScreen
      current={viewFor(brand.data, me.organisationId)}
      themes={THEMES.map(({ id, name, picture }) => ({ id, name, picture }))}
      fallback={installTheme().id}
      logo={brandOf('dark', brand.data.name).picture ?? DEFAULT_ICON}
      ownAddress={companyAddresses()}
      previewFonts={process.env.LMS_FONT_PREVIEW === 'true'}
    />
  ) : (
    <BrandProblem path={entry.path} problem={problemOf(brand)} />
  );
});
