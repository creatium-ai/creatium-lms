import 'server-only';
import type { BrandLook } from '@open-lms/contracts';
import { loadBrand } from '../../../../../_api/brand';
import { fetchPaths } from '../../../../../_api/learning-paths';
import { badgeColors } from '../../../../../_badges/colors';
import type { Finished } from './draft';

export interface BadgeFormData {
  colors: BrandLook;
  /** The learning paths of the company. None: the form does not speak of them. */
  paths: readonly Finished[];
}

const PAGE = 100;
/** As many as anyone looks through. A company with more has the newest ones. */
const MOST_PAGES = 5;

async function loadPaths(): Promise<Finished[]> {
  const paths: Finished[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MOST_PAGES; page++) {
    const query = new URLSearchParams({ limit: String(PAGE), ...(cursor && { cursor }) });
    const answer = await fetchPaths(query.toString());
    if (!answer.ok) {
      return paths;
    }
    paths.push(...answer.data.items.map(({ id, title }) => ({ id, title })));
    cursor = answer.data.nextCursor;
    if (cursor === null) {
      break;
    }
  }
  return paths;
}

/** What the form needs beside the badge itself. */
export async function loadFormData(): Promise<BadgeFormData> {
  const [brand, paths] = await Promise.all([loadBrand(), loadPaths()]);
  return { colors: badgeColors(brand.look), paths };
}
