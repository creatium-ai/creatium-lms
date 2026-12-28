import { PackageSeen } from '@open-lms/contracts';

const NAME = 'seenPackage';

/**
 * Which package the page showed, as the end of the API's address. Null when what the page sent is
 * no such thing: left out, the package would go in without being compared.
 */
export function seenQuery(request: Request): string | null {
  const given = new URL(request.url).searchParams.get(NAME) ?? undefined;
  const seen = PackageSeen.safeParse({ [NAME]: given });
  if (!seen.success) {
    return null;
  }
  const { seenPackage } = seen.data;
  return seenPackage ? `?${NAME}=${seenPackage}` : '';
}
