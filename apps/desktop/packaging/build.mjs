import console from 'node:console';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import process from 'node:process';
import { build } from 'electron-builder';

const metadata = JSON.parse(await readFile('package.json', 'utf8'));
const output = resolve('dist', new Date().toISOString().replaceAll(':', '-'));
const source = join(output, 'source');
const id = 'org.openlms.yourlms.test';
const name = 'Your LMS Test';

// Preserve the checkout layout for relative font and cover URLs. Never include
// workspace dependencies, test fixtures or unrelated web files.
async function stage() {
  await mkdir(source, { recursive: true });
  const manifest = {
    name: 'your-lms-test',
    productName: name,
    description: metadata.description,
    version: metadata.version,
    author: 'Your LMS contributors',
    type: 'module',
    main: 'desktop/packaging/entry.mjs',
  };
  await writeFile(join(source, 'package.json'), JSON.stringify(manifest));
  const files = ['packaging/entry.mjs', 'packaging/sample.mjs', 'daylight.jpg'];
  for (const item of await readdir('.', { withFileTypes: true })) {
    if (
      item.isDirectory() &&
      ['reminders', 'today', 'updates', 'quick', 'calendar', 'background'].includes(item.name)
    ) {
      files.push(item.name);
    } else if (item.isFile() && /\.(?:m?js|cjs|css|html)$/.test(item.name)) {
      files.push(item.name);
    }
  }
  for (const file of files) {
    await cp(file, join(source, 'desktop', file), {
      recursive: true,
      filter: (file) => basename(file) !== '__tests__',
    });
  }
  await stageAssets();
}

async function stageAssets() {
  // Quick open uses these eight local covers while offline.
  const photos = 'app/admin/(shell)/courses/_cover/photos';
  const covers = (await readdir(join('../web', photos)))
    .filter((file) => file.endsWith('.webp'))
    .map((file) => join(photos, file));
  for (const file of [
    'public/assets/site/fonts/inter.woff2',
    'public/assets/site/fonts/LICENSE.txt',
    ...covers,
    'public/entry/sample.html',
    'public/entry/sample.webp',
  ]) {
    await cp(join('../web', file), join(source, 'web', file));
  }
}

const config = {
  appId: id,
  protocols: [{ name: 'Open in ' + name, schemes: ['yourlms'] }],
  directories: { app: source, output, buildResources: 'packaging' },
  electronVersion: metadata.devDependencies.electron,
  npmRebuild: false,
  asar: true,
  publish: null,
  compression: 'normal',
  electronFuses: {
    runAsNode: false,
    enableCookieEncryption: true,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    // The three sandboxed local windows load HTML and CSS from the app archive.
    // Chromium's regular file loader cannot resolve files inside an ASAR.
    grantFileProtocolExtraPrivileges: true,
  },
  win: {
    target: ['nsis', 'portable'],
    icon: 'icon.png',
    requestedExecutionLevel: 'asInvoker',
    signExecutable: false,
  },
  nsis: {
    artifactName: 'Your-LMS-Test-Setup-${version}-${arch}.${ext}',
    oneClick: false,
    perMachine: false,
    allowElevation: false,
    packElevateHelper: false,
    runAfterFinish: false,
    include: 'packaging/uninstall.nsh',
  },
  portable: { artifactName: 'Your-LMS-Test-Portable-${version}-${arch}.${ext}' },
  mac: {
    extendInfo: {
      NSMicrophoneUsageDescription: 'Use your microphone for spoken lessons.',
      NSCameraUsageDescription: 'Use your camera for video lessons.',
    },
    target: 'dmg',
    identity: null,
    notarize: false,
    hardenedRuntime: false,
    icon: 'icon.png',
    category: 'public.app-category.education',
    artifactName: 'Your-LMS-Test-Mac-${version}-${arch}.${ext}',
  },
};

async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
  }
  return hash.digest('hex') + '  ' + basename(file);
}

if (!['win32', 'darwin'].includes(process.platform)) {
  throw new Error('Run on Windows or macOS.');
}
if (
  Object.keys(process.env).some((key) =>
    /^(?:(?:WIN_|MAC_)?CSC_(?:LINK|KEY_PASSWORD|NAME)|APPLE_)/i.test(key),
  )
) {
  throw new Error('Use a clean environment without signing settings.');
}
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
await stage();
const artifacts = await build({ config, publish: 'never' });
const files = artifacts.filter((file) => /\.(exe|dmg)$/.test(file));
if (files.length !== (process.platform === 'darwin' ? 1 : 2)) {
  throw new Error('Missing Test artifacts');
}
const sums = [];
for (const file of files) {
  sums.push(await checksum(file));
}
await writeFile(join(output, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
console.info(output);
