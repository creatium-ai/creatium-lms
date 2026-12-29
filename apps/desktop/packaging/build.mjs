import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import process from 'node:process';
import { build } from 'electron-builder';
import { checkArchive, stage } from './files.mjs';
import { linkScheme } from './product.mjs';
import { buildSettings, macSettings } from './settings.mjs';

const settings = buildSettings(process.argv.slice(2), process.platform, process.env);
const { name, id, release, identity } = settings;
if (!release) {
  process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
}
const metadata = JSON.parse(await readFile('package.json', 'utf8'));
const output = resolve(
  release ? 'dist/mac-release' : 'dist',
  new Date().toISOString().replaceAll(':', '-'),
);
const source = join(output, 'source');
const prefix = name.replaceAll(' ', '-');

/** @type {import('electron-builder').Configuration} */
const config = {
  appId: id,
  productName: name,
  protocols: [{ name: 'Open in ' + name, schemes: [linkScheme] }],
  directories: { app: source, output, buildResources: 'packaging' },
  electronVersion: metadata.devDependencies.electron,
  npmRebuild: false,
  asar: true,
  afterPack({ packager, appOutDir }) {
    checkArchive(join(packager.getResourcesDir(appOutDir), 'app.asar'), release);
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
    icon: 'icon.png',
    requestedExecutionLevel: 'asInvoker',
    signExecutable: false,
  },
  nsis: {
    artifactName: prefix + '-Setup-${version}-${arch}.${ext}',
    oneClick: false,
    perMachine: false,
    allowElevation: false,
    packElevateHelper: false,
    runAfterFinish: false,
    include: 'packaging/uninstall.nsh',
  },
  portable: { artifactName: prefix + '-Portable-${version}-${arch}.${ext}' },
  ...(release && { dmg: { writeUpdateInfo: false } }),
  mac: {
    extendInfo: {
      NSMicrophoneUsageDescription: 'Use your microphone for spoken lessons.',
      NSCameraUsageDescription: 'Use your camera for video lessons.',
    },
    ...macSettings(settings),
    icon: 'icon.png',
    category: 'public.app-category.education',
    artifactName: prefix + '-Mac-${version}-${arch}.${ext}',
  },
};

async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
  }
  return hash.digest('hex') + '  ' + basename(file);
}

await stage(source, metadata, name, release);
const artifacts = await build({ config, publish: 'never' });
const files = artifacts.filter((file) => /\.(exe|dmg)$/.test(file));
if (release) {
  if (
    files.length !== 2 ||
    !['arm64', 'x64'].every((arch) => files.some((file) => file.endsWith('-' + arch + '.dmg')))
  ) {
    throw new Error('Expected one arm64 and one x64 disk image.');
  }
  execFileSync('/bin/bash', ['packaging/check-release.sh', output, name, identity], {
    stdio: 'inherit',
  });
} else if (files.length !== (process.platform === 'darwin' ? 1 : 2)) {
  throw new Error('Missing Test artifacts');
}
const sums = [];
for (const file of files) {
  sums.push(await checksum(file));
}
await writeFile(join(output, release ? 'SHA256SUMS' : 'SHA256SUMS.txt'), sums.join('\n') + '\n');
console.info(output);
