import { headers } from 'next/headers';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { loadBrand } from '../_api/brand';
import { companyAddresses } from '../_api/company';
import { learnersLink } from '../_lms/learners-link';
import { classify, type Device } from './device';
import { Download, NotConfigured } from './Download';
import { canEmailLink } from './mail';
import { release } from './release';
import { testApp } from './staging';

function pageLink(address: string, admin: boolean) {
  const site = new URL(address);
  const link = new URL(admin ? '/admin/settings/general/desktop' : '/settings/desktop', site);
  if (companyAddresses()) {
    link.searchParams.set('address', site.pathname.slice(1));
  }
  return link.href;
}

async function availableFiles(admin: boolean) {
  return release() ?? (admin ? testApp() : null);
}

async function offerEmail(device: Device, admin: boolean) {
  return (
    (device === 'phone' || device === 'apple') && (await canEmailLink(admin).catch(() => false))
  );
}

export async function desktopPage(admin: boolean) {
  const files = await availableFiles(admin);
  if (!files) {
    return admin ? <NotConfigured /> : notFound();
  }
  const brand = await loadBrand();
  if (!admin && !brand.desktopApp) {
    return notFound();
  }
  const address = await learnersLink();
  if (!address || brand.isUnread) {
    return <p role="alert">Couldn’t load your LMS. Refresh to try again.</p>;
  }
  const agent = (await headers()).get('user-agent') ?? '';
  const initial = classify(agent, 0);
  const email = !('test' in files) && (await offerEmail(initial, admin));
  return (
    <Download
      initial={initial}
      files={files}
      address={address}
      link={pageLink(address, admin)}
      admin={admin}
      visible={!!brand.desktopApp}
      canEmail={email}
    >
      <Image
        src="/assets/desktop-today.png"
        width={714}
        height={906}
        alt="Today and next in the desktop app"
        unoptimized
      />
    </Download>
  );
}
