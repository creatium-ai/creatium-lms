import { DownloadIcon } from '@open-lms/maker-ui';
import type { Device } from './device';
import type { Release } from './release';
import s from './desktop.module.css';

const platforms = ['windows', 'apple', 'intel'] as const;
const names = { windows: 'Windows', apple: 'Mac with Apple chip', intel: 'Mac with Intel chip' };

function Details({ files }: { files: Release }) {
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

export function Files({ files, platform }: { files: Release; platform: Exclude<Device, 'phone'> }) {
  const main = platform === 'other' ? null : platform;
  const others = platforms.filter((id) => id !== main);
  return (
    <>
      {main ? (
        <a className={s.primary} href={files.base + files[main].name} referrerPolicy="no-referrer">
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
      <div className={s.others}>
        Also for{' '}
        {others.map((id) => (
          <a key={id} href={files.base + files[id].name} referrerPolicy="no-referrer">
            {names[id]}
          </a>
        ))}
      </div>
    </>
  );
}
