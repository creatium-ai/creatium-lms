import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { currentTheme } from '../(learner)/_themes/current';
import { loadBrand } from '../_api/brand';
import { companyAddresses } from '../_api/company';
import { STANDARD_LOOK } from '../_brand/palette';
import { learnersLink } from '../_lms/learners-link';
import { Preview } from '../admin/(shell)/brand/_screen/Preview';
import { classify } from './device';
import { Download } from './Download';
import { release } from './release';

export async function desktopPage(admin: boolean) {
  const files = release();
  if (!files) {
    return notFound();
  }
  const brand = await loadBrand();
  if (!admin && !brand.desktopApp) {
    return notFound();
  }
  const [address, theme] = await Promise.all([learnersLink(), currentTheme()]);
  if (!address || brand.isUnread) {
    return <p role="alert">Couldn’t load your LMS. Refresh to try again.</p>;
  }
  const agent = (await headers()).get('user-agent') ?? '';
  const site = new URL(address);
  const link = new URL('/settings/desktop', site);
  if (companyAddresses()) {
    link.searchParams.set('address', site.pathname.slice(1));
  }
  return (
    <Download
      initial={classify(agent, 0)}
      files={files}
      address={address}
      link={link.href}
      admin={admin}
      visible={!!brand.desktopApp}
    >
      <Preview theme={theme.id} look={brand.look ?? STANDARD_LOOK} />
    </Download>
  );
}
