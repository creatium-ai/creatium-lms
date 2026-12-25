import { type WebsiteBrand } from '@open-lms/contracts';
import { type Fetch } from '../lti/tool-fetch.js';
import { colorsOf } from './colors.js';
import { cornersOf } from './corners.js';
import { rulesOf, variablesOf } from './css.js';
import { fontsOf } from './fonts.js';
import { pageOf } from './page.js';
import { LIMITS, websiteReader } from './website-files.js';

/** A page without a color or a font of its own shows no brand, such as one that refuses us. */
const isBrand = ({ colors, headingFont, bodyFont }: WebsiteBrand): boolean =>
  colors.main !== null || headingFont !== null || bodyFont !== null;

/**
 * What a website looks like, from the page and the style sheets it links. No script of it runs, so
 * a page that is only made by scripts says little. Nothing of it is kept.
 */
export async function readBrand(fetch: Fetch, website: URL): Promise<WebsiteBrand | null> {
  const read = websiteReader(fetch);
  const file = await read(website, 'text/html', LIMITS.pageBytes);
  if (!file) {
    return null;
  }
  const page = pageOf(file);
  const sheets = await Promise.all(
    page.sheets.slice(0, LIMITS.sheets).map((sheet) => read(sheet, 'text/css', LIMITS.sheetBytes)),
  );
  const texts = [...sheets.map((sheet) => sheet?.text ?? ''), ...page.styles];
  const rules = texts.flatMap(rulesOf);
  const styles = { rules, variables: variablesOf(rules), themeColor: page.themeColor };
  const brand = { ...colorsOf(styles), ...fontsOf(styles), corners: cornersOf(styles) };
  return isBrand(brand) ? brand : null;
}
