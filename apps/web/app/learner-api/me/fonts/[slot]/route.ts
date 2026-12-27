import { readFontFile } from '../../../../_api/brand-fonts';

export async function GET(request: Request, context: { params: Promise<{ slot: string }> }) {
  return readFontFile(request, (await context.params).slot);
}
