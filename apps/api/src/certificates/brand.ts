import { findBrand, findBrandPicture, type Database } from '@open-lms/db';
import sharp from 'sharp';
import { readableOn } from '../mail/colour.js';
import type { PrintBrand } from './document.js';
import { tokens } from './theme.js';

const MOST_PIXELS = 4096 ** 2;
/** Sharp on paper, and small in the file. */
const WIDTH = 800;

/** The logo as the PNG a page can hold. One that can't be read is left out, not worth a failure. */
async function logoOf(db: Database, organisationId: string): Promise<Buffer | undefined> {
  const logo = await findBrandPicture(db, organisationId, 'logo');
  if (!logo) {
    return undefined;
  }
  try {
    return await sharp(logo.bytes, { limitInputPixels: MOST_PIXELS })
      .resize({ width: WIDTH, height: WIDTH, fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch {
    return undefined;
  }
}

/** The company's own look on its certificates: its logo, and its color where people can read it. */
export async function printBrand(db: Database, organisationId: string): Promise<PrintBrand> {
  const [{ look }, logo] = await Promise.all([
    findBrand(db, organisationId),
    logoOf(db, organisationId),
  ]);
  const primary = look ? readableOn(look.mainColor, tokens.surface.white) : undefined;
  return { primary, logo };
}
