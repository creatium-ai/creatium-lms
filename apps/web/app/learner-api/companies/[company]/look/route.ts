import { readCompany } from '../../../../_api/company';
import { companyBrand } from '../../../../_api/company-brand';
import { paletteOf } from '../../../../_brand/palette';
import { ENTRY_COPY } from '../../../../admin/_entry/copy';
import { signInWords } from '../../../../admin/_entry/sign-in-words';

// Keycloak's pages, at another address, read it. No cookie counts here, and all of it stands on the
// company's own sign-in page, which anyone can open.
const HEADERS = {
  'access-control-allow-origin': '*',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};
// The company's sign-in page fetches it anew each time, and Keycloak's pages come right after. A
// minute is enough for that, and a sign-in opened by itself is no longer behind than this.
const KEPT = { ...HEADERS, 'cache-control': 'private, max-age=60' };

/** A company's look, for the steps of its sign-in that Keycloak draws (see company-look.js there). */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ company: string }> },
): Promise<Response> {
  const { company } = await params;
  const result = await readCompany(company);
  if (!result.ok) {
    const status = result.failure.status === 404 ? 404 : 500;
    return Response.json({ error: { code: result.failure.code } }, { status, headers: HEADERS });
  }
  const { name, picture, icon, photo, look } = companyBrand(company, result.data);
  const { action, accent, page } = look ? paletteOf(look) : {};
  return Response.json(
    {
      name,
      line: signInWords().lead ?? ENTRY_COPY.learnerLead,
      logo: picture,
      icon,
      photo,
      colors: look ? { main: action, accent, page } : null,
    },
    { headers: KEPT },
  );
}
