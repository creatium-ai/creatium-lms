import { DownloadIcon } from '@open-lms/maker-ui';
import type { Device } from './device';
import type { Release } from './release';
import type { TestApp } from './staging';
import s from './desktop.module.css';
import controls from './controls.module.css';

const platforms = ['windows', 'apple', 'intel'] as const;
const chips = { apple: 'Apple chip', intel: 'Intel chip' };
const names = {
  windows: 'Windows',
  apple: 'Mac with ' + chips.apple,
  intel: 'Mac with ' + chips.intel,
};

type Computer = Exclude<Device, 'phone' | 'app'>;
type FilesForDisplay = Omit<Release, 'base'>;

type Download = (platform: (typeof platforms)[number]) => string;
type Choices = { platform: Computer; download: Download };

function Details({ files }: { files: FilesForDisplay }) {
  return (
    <details>
      <summary>Details</summary>
      <dl>
        {platforms.map((id) => (
          <div key={id}>
            <dt>
              {names[id]} · {(files[id].bytes / 1e6).toFixed(1)} MB · SHA-256
            </dt>
            <dd>
              <code>{files[id].sha256}</code>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function TestFile({ files, company }: { files: TestApp; company: string }) {
  const query = new URLSearchParams({ company, build: files.build });
  return (
    <>
      <a
        className={s.primary}
        href={'/admin/settings/general/desktop/test?' + query}
        referrerPolicy="no-referrer"
      >
        <DownloadIcon size={20} />
        Download for Windows
      </a>
      <div className={s.meta}>
        Version {files.version} · {Math.round(files.bytes / 1e6)} MB
      </div>
      <p>Unsigned test file for administrators only.</p>
    </>
  );
}

function MacChoices({ download }: { download: Download }) {
  return (
    <div className={controls.chips} role="group" aria-label="Download for Mac">
      {(['apple', 'intel'] as const).map((chip) => (
        <a key={chip} className={s.primary} href={download(chip)} referrerPolicy="no-referrer">
          <DownloadIcon size={20} />
          {chips[chip]}
        </a>
      ))}
    </div>
  );
}

function MainDownload({ platform, download }: Choices) {
  if (platform === 'mac') {
    return <MacChoices download={download} />;
  }
  if (platform === 'other') {
    return <strong>Available for Windows and Mac</strong>;
  }
  return (
    <a className={s.primary} href={download(platform)} referrerPolicy="no-referrer">
      <DownloadIcon size={20} />
      Download for {platform === 'windows' ? 'Windows' : 'Mac'}
    </a>
  );
}

function Alternatives({ download, platform }: Choices) {
  const others = platforms.filter((id) =>
    platform === 'mac' ? id === 'windows' : id !== platform,
  );
  return (
    <div className={s.others}>
      Also for{' '}
      {others.map((id) => (
        <a key={id} href={download(id)} referrerPolicy="no-referrer">
          {names[id]}
        </a>
      ))}
    </div>
  );
}

export function Files({
  files,
  company,
  platform,
  admin,
}: {
  files: FilesForDisplay | TestApp;
  company: string;
  platform: Computer;
  admin: boolean;
}) {
  if ('test' in files) {
    return <TestFile files={files} company={company} />;
  }
  const download: Download = (id) => {
    const query = new URLSearchParams({ company, sha256: files[id].sha256 });
    if (admin) {
      query.set('from', 'admin');
    }
    return '/learner-api/desktop/' + id + '?' + query;
  };
  const main = platform === 'other' || platform === 'mac' ? null : platform;
  return (
    <>
      <MainDownload platform={platform} download={download} />
      <div className={s.meta}>
        Version {files.version}
        {main ? ' · ' + Math.round(files[main].bytes / 1e6) + ' MB' : ''}
        {main && main !== 'windows' ? ' · ' + chips[main] : ''}
        <Details files={files} />
      </div>
      <Alternatives platform={platform} download={download} />
    </>
  );
}
