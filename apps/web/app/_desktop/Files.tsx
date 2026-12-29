import { DownloadIcon } from '@open-lms/maker-ui';
import type { Device } from './device';
import type { Release } from './release';
import type { TestApp } from './staging';
import s from './desktop.module.css';

const platforms = ['windows', 'apple', 'intel'] as const;
const names = { windows: 'Windows', apple: 'Mac with Apple chip', intel: 'Mac with Intel chip' };

type FilesForDisplay = Omit<Release, 'base'>;

function download(platform: (typeof platforms)[number], company: string) {
  return '/learner-api/desktop/' + platform + '?company=' + encodeURIComponent(company);
}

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
  return (
    <>
      <a
        className={s.primary}
        href={'/admin/settings/general/desktop/test?company=' + encodeURIComponent(company)}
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

function Alternatives({
  company,
  main,
}: {
  company: string;
  main: (typeof platforms)[number] | null;
}) {
  const others = platforms.filter((id) => id !== main);
  return (
    <div className={s.others}>
      Also for{' '}
      {others.map((id) => (
        <a key={id} href={download(id, company)} referrerPolicy="no-referrer">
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
}: {
  files: FilesForDisplay | TestApp;
  company: string;
  platform: Exclude<Device, 'phone'>;
}) {
  if ('test' in files) {
    return <TestFile files={files} company={company} />;
  }
  const main = platform === 'other' ? null : platform;
  return (
    <>
      {main ? (
        <a className={s.primary} href={download(main, company)} referrerPolicy="no-referrer">
          <DownloadIcon size={20} />
          Download for {main === 'windows' ? 'Windows' : 'Mac'}
        </a>
      ) : (
        <strong>Available for Windows and Mac</strong>
      )}
      <div className={s.meta}>
        Version {files.version}
        {main ? ' · ' + Math.round(files[main].bytes / 1e6) + ' MB' : ''}
        {main && main !== 'windows' ? ' · ' + names[main].slice(9) : ''}
        <Details files={files} />
      </div>
      <Alternatives main={main} company={company} />
    </>
  );
}
