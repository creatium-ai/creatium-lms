import 'server-only';
import { createHash } from 'node:crypto';
import type { Stats } from 'node:fs';
import { open, lstat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { Readable } from 'node:stream';
import { attachment, unavailable } from './company';
import { release } from './release';

export interface TestApp {
  test: true;
  name: string;
  version: string;
  build: string;
  bytes: number;
}
const limit = 1024 ** 3;

// Independent, server-only opt-in. Never infer the tier from a request header or NODE_ENV.
function staging() {
  const {
    LMS_DEPLOYMENT_TIER: tier,
    DESKTOP_TEST_ENABLED: enabled,
    LMS_WEB_URL: web,
    DESKTOP_TEST_ORIGIN: origin,
  } = process.env;
  if (tier !== 'staging' || enabled !== 'true' || !origin || !web || !URL.canParse(web)) {
    return false;
  }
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

// Every copy of the web server must name the same build, so nothing of its own disk goes in.
const buildId = (version: string, { size }: Stats) =>
  createHash('sha256').update(`${version}:${size}`).digest('hex');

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
  const build = buildId(version, file);
  const info: TestApp = { test: true, name, version, bytes: file.size, build };
  return { path, info };
}

export async function testApp() {
  return (await settings())?.info ?? null;
}

export async function downloadTest(build: string | null, name: string | null, home: string | null) {
  const item = await settings();
  if (!item) {
    return unavailable(404);
  }
  if (build !== item.info.build) {
    return unavailable(409);
  }
  const handle = await open(item.path, 'r').catch(() => null);
  if (!handle) {
    return unavailable(404);
  }
  const stat = await handle.stat().catch(() => null);
  if (!stat?.isFile() || buildId(item.info.version, stat) !== build) {
    await handle.close();
    return unavailable(stat?.isFile() ? 409 : 404);
  }
  const body = Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>;
  return new Response(body, {
    headers: attachment(name, home, {
      name: 'LMS-Test-' + item.info.version + '.exe',
      bytes: stat.size,
    }),
  });
}
