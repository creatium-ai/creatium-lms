import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { env } from 'node:process';
import { createInterface } from 'node:readline';
import { URL } from 'node:url';
import native from '../native.cjs';

export function source(path) {
  return readFileSync(
    new URL('../node_modules/react-native-webview/' + path, import.meta.url),
    'utf8',
  );
}

export function android() {
  const files = {};
  native.android(
    (name) => source('android/src/main/java/com/reactnativecommunity/webview/' + name),
    (name, code) => {
      files[name] = code;
    },
  );
  return files;
}

const fixture = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function generate(dir) {
  const files = android();
  const chrome = files['RNCWebChromeClient.java'];
  const manager = files['RNCWebViewManagerImpl.kt'];
  const windows = chrome.match(
    /private static final java\.util\.Map<String, Message> windows[^]*?attachWindow\([^]*?\n {4}\}/,
  )[0];
  const listener = manager.match(/webView\.setDownloadListener\([^]*?\n {8}\}\)/)[0];
  const attach = manager.match(/view\.lmsOrigin = source[^]*?(?=val previousUrl)/)[0];
  const java = fixture('windows.java').replace('// Window methods', windows);
  const kotlin = fixture('downloads.kt')
    .replace('// Download listener', listener)
    .replace('// Window source', attach);
  writeFileSync(join(dir, 'Windows.java'), java);
  writeFileSync(join(dir, 'Downloads.kt'), kotlin);
}

const jar = 'downloads.jar';

function compile(cwd) {
  generate(cwd);
  execFileSync('javac', ['Windows.java'], { cwd });
  const studio =
    env.ProgramFiles && join(env.ProgramFiles, 'Android/Android Studio/plugins/Kotlin/kotlinc');
  const home = env.KOTLIN_HOME ?? studio;
  const args = ['-nowarn', '-classpath', cwd, 'Downloads.kt', '-d', jar];
  const classpath = [cwd, jar];
  if (home && existsSync(home)) {
    const libs = join(home, 'lib', '*');
    execFileSync(
      'java',
      ['-classpath', libs, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', ...args],
      { cwd },
    );
    return ['java', '-cp', [...classpath, libs].join(delimiter)];
  }
  execFileSync('kotlinc', args, { cwd });
  return ['kotlin', '-cp', classpath.join(delimiter)];
}

export async function downloads(file, open) {
  const cwd = mkdtempSync(join(tmpdir(), 'mobile-downloads-'));
  let child;
  try {
    const [command, ...args] = compile(cwd);
    child = spawn(command, [...args, 'DownloadsKt', file], {
      cwd,
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 10000,
    });
    const done = once(child, 'close');
    const results = [];
    for await (const line of createInterface({ input: child.stdout })) {
      if (line.startsWith('lms-window:')) {
        const { uri, baseUrl } = open(line);
        child.stdin.write(uri + '\n' + baseUrl + '\n');
      } else {
        results.push(line);
      }
    }
    const [code] = await done;
    if (code !== 0) {
      throw new Error('Download failed');
    }
    return results;
  } finally {
    child?.kill();
    rmSync(cwd, { recursive: true, force: true });
  }
}
