import 'server-only';
import { loadBrand } from '../_api/brand';
import { release } from './release';

export async function desktopVisible() {
  return Boolean(release() && (await loadBrand()).desktopApp);
}
