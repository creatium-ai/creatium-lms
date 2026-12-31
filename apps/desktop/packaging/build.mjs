import { name as product, icon } from '../brand.mjs';
import console from 'node:console';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import process from 'node:process';
import { build } from 'electron-builder';
import { setupAddress } from '../../../packages/contracts/desktop.mjs';
import { asar } from './asar.mjs';
import { checkArchive, stage } from './files.mjs';

const metadata = JSON.parse(await readFile('package.json', 'utf8'));
const output = resolve('dist', new Date().toISOString().replaceAll(':', '-'));
const source = join(output, 'source');
const id = 'org.openlms.yourlms.test';
const name = product + ' Test';

/** @type {import('electron-builder').Configuration} */
const config = {
  appId: id,
  protocols: [{ name: 'Open in ' + name, schemes: ['yourlms'] }],
  directories: { app: source, output, buildResources: 'packaging' },
  electronVersion: metadata.devDependencies.electron,
  npmRebuild: false,
  asar: true,
  afterPack({ packager, appOutDir }) {
    checkArchive(join(packager.getResourcesDir(appOutDir), 'app.asar'), asar);
  },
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
    icon: resolve(icon),
    requestedExecutionLevel: 'asInvoker',
    signExecutable: false,
  },
  nsis: {
    artifactName: 'Your-LMS-Test-Setup-${version}-${arch}.${ext}',
    // No choices and no last page: it installs for this person and opens the app.
    oneClick: true,
    perMachine: false,
    allowElevation: false,
    packElevateHelper: false,
    runAfterFinish: true,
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
    icon: resolve(icon),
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
const home = setupAddress(process.env.DESKTOP_LMS_URL, true);
if (process.env.DESKTOP_LMS_URL && !home) {
  throw new Error('Invalid DESKTOP_LMS_URL');
}
await stage(source, metadata, name);
if (home) {
  await writeFile(
    join(source, 'apps/desktop/build-home.mjs'),
    'export const buildHome = ' + JSON.stringify(home) + ';\n',
  );
}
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
