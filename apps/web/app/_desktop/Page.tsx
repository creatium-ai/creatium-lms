import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { learnerPage } from '../_phone/home';
import { loadBrand } from '../_api/brand';
import { companyAddresses } from '../_api/company';
import { desktopHome } from './company';
import { classify, type Device } from './device';
import { Download, NotConfigured } from './Download';
import { ADMIN_DOWNLOADS, LEARNER_DOWNLOADS } from './links';
import { canEmailLink } from './mail';
import { PhoneCard } from './PhoneCard';
import { Preview } from './Preview';
import { release } from './release';
import { testApp } from './staging';

function pageLink(address: string, admin: boolean) {
  const site = new URL(address);
  const link = new URL(admin ? ADMIN_DOWNLOADS : LEARNER_DOWNLOADS, site);
  if (companyAddresses()) {
    link.searchParams.set('address', site.pathname.slice(1));
  }
  return link.href;
}

async function availableFiles(admin: boolean) {
  const verified = release();
  if (verified) {
    const { base: _mirror, ...files } = verified;
    return files;
  }
  return admin ? testApp() : null;
}

async function offerEmail(device: Device, admin: boolean) {
  return (device === 'phone' || device === 'mac') && (await canEmailLink(admin).catch(() => false));
}

const phoneCode = (address: string | null) =>
  address && <PhoneCard address={learnerPage(address)} />;

const thisDevice = async () => classify((await headers()).get('user-agent') ?? '', 0);

/** Nobody scans the screen of the phone they hold. */
async function noDownload(id: string) {
  const isPhone = (await thisDevice()) === 'phone';
  return <NotConfigured>{isPhone ? null : phoneCode(await desktopHome(id))}</NotConfigured>;
}

export async function desktopPage(admin: boolean, id: string) {
  const files = await availableFiles(admin);
  if (!files) {
    return admin ? noDownload(id) : notFound();
  }
  const brand = await loadBrand();
  if (brand.isUnread) {
    return <p role="alert">Couldn’t load your LMS. Refresh to try again.</p>;
  }
  if (!admin && !brand.desktopApp) {
    return notFound();
  }
  const address = await desktopHome(id);
  const initial = await thisDevice();
  const email = !('test' in files) && (await offerEmail(initial, admin));
  return (
    <Download
      initial={initial}
      company={{ id, name: brand.name, icon: brand.icon }}
      files={files}
      address={address}
      link={address && pageLink(address, admin)}
      admin={admin}
      visible={!!brand.desktopApp}
      canEmail={email}
      code={phoneCode(address)}
    >
      <Preview name={brand.name} />
    </Download>
  );
}
