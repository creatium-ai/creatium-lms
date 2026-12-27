import 'server-only';
import { open, lstat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { Readable } from 'node:stream';
import { release } from './release';

export interface TestApp {
  test: true;
  name: string;
  version: string;
  bytes: number;
}
const limit = 1024 ** 3;

// Independent, server-only opt-in. Never infer the tier from a request header or NODE_ENV.
function staging() {
  const {
    LMS_DEPLOYMENT_TIER: tier,
    DESKTOP_TEST_ENABLED: enabled,
    LMS_WEB_URL: web,
  } = process.env;
  if (tier !== 'staging' || enabled !== 'true' || !web || !URL.canParse(web)) {
    return false;
  }
  const origin = 'https://staging.lms.creatium.com';
  const url = new URL(web);
  return url.protocol === 'https:' && url.origin === origin && url.href === origin + '/';
}

function configuredFile() {
  const {
    DESKTOP_TEST_FILE: path,
    DESKTOP_TEST_NAME: name,
    DESKTOP_TEST_VERSION: version,
  } = process.env;
  if (
    !path ||
    !isAbsolute(path) ||
    !path.endsWith('.exe') ||
    !name?.trim() ||
    name.length > 60 ||
    !version ||
    !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(version)
  ) {
    return null;
  }
  return { path, name: name.trim(), version };
}

async function settings() {
  if (!staging() || release()) {
    return null;
  }
  const configured = configuredFile();
  if (!configured) {
    return null;
  }
  const { path, name, version } = configured;
  const file = await lstat(path).catch(() => null);
  if (!file?.isFile() || file.size <= 0 || file.size > limit) {
    return null;
  }
  const info: TestApp = { test: true, name, version, bytes: file.size };
  return { path, info, file };
}

export async function testApp() {
  return (await settings())?.info ?? null;
}

export async function downloadTest() {
  const item = await settings();
  const missing = () => new Response(null, { status: 404 });
  if (!item) {
    return missing();
  }
  const handle = await open(item.path, 'r').catch(() => null);
  if (!handle) {
    return missing();
  }
  const stat = await handle.stat().catch(() => null);
  if (
    !stat?.isFile() ||
    stat.size !== item.file.size ||
    stat.ino !== item.file.ino ||
    stat.dev !== item.file.dev
  ) {
    await handle.close();
    return missing();
  }
  const body = Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>;
  return new Response(body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="LMS-Test-' + item.info.version + '.exe"',
      'Content-Length': String(stat.size),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
