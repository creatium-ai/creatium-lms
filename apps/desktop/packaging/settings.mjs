import { execFileSync } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { testProduct } from './product.mjs';

const credentials = ['APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER'];
const signingSetting = /^(?:(?:WIN_|MAC_)?CSC_(?:LINK|KEY_PASSWORD|NAME|KEYCHAIN)|APPLE_)/i;

function releaseProduct(env) {
  const name = env.DESKTOP_APP_NAME ?? 'Your LMS';
  const id = env.DESKTOP_APP_ID ?? 'org.openlms.yourlms';
  // Electron uses productName for the profile, even when the bundle ID differs.
  if (
    name.length > 64 ||
    !/^[A-Za-z][A-Za-z0-9]*(?:[ -][A-Za-z0-9]+)*$/.test(name) ||
    name.toLowerCase() === testProduct.name.toLowerCase()
  ) {
    throw new Error('Invalid or reserved DESKTOP_APP_NAME.');
  }
  const labels = id.split('.');
  if (
    id.length > 200 ||
    labels.length < 3 ||
    labels.some((part) => !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(part)) ||
    id === testProduct.id
  ) {
    throw new Error('Invalid or reserved DESKTOP_APP_ID.');
  }
  return { name, id };
}

function keychainIdentities(keychain) {
  const args = ['find-identity', '-v', '-p', 'codesigning'];
  if (keychain) {
    args.push(keychain);
  }
  return execFileSync('/usr/bin/security', args, { encoding: 'utf8' });
}

function releaseIdentity(env, findIdentities) {
  for (const key of credentials) {
    if (!env[key]?.trim()) {
      throw new Error('Missing ' + key);
    }
  }
  const key = env.APPLE_API_KEY;
  const info = isAbsolute(key) && statSync(key, { throwIfNoEntry: false });
  if (!info || !info.isFile() || !info.size) {
    throw new Error('APPLE_API_KEY must be an absolute path to a nonempty key file.');
  }
  accessSync(key, constants.R_OK);
  const identities = findIdentities(env.CSC_KEYCHAIN);
  const match = identities.match(/\b([A-Fa-f0-9]{40}) "Developer ID Application: [^"]+"/);
  if (!match) {
    throw new Error('No valid Developer ID Application identity in the keychain.');
  }
  return match[1];
}

export function buildSettings(args, platform, env, findIdentities = keychainIdentities) {
  const signing = Object.keys(env).filter((key) => signingSetting.test(key));
  if (args.length === 0) {
    if (!['win32', 'darwin'].includes(platform)) {
      throw new Error('Run on Windows or macOS.');
    }
    if (signing.length) {
      throw new Error('Use a clean environment without signing settings.');
    }
    return { ...testProduct, release: false, identity: null };
  }
  if (args.length !== 1 || args[0] !== '--mac-release' || platform !== 'darwin') {
    throw new Error('Only --mac-release on macOS is supported.');
  }
  if (signing.some((key) => key !== 'CSC_KEYCHAIN' && !credentials.includes(key))) {
    throw new Error('Use only a keychain identity and Apple API key settings.');
  }
  return { ...releaseProduct(env), release: true, identity: releaseIdentity(env, findIdentities) };
}

/** @returns {import('electron-builder').MacConfiguration} */
export function macSettings({ release, identity }) {
  if (!release) {
    return { target: 'dmg', identity: null, notarize: false, hardenedRuntime: false };
  }
  const entitlements = 'packaging/release.plist';
  return {
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    type: 'distribution',
    identity,
    forceCodeSigning: true,
    notarize: true,
    hardenedRuntime: true,
    entitlements,
    entitlementsInherit: entitlements,
  };
}
