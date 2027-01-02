import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, test } from 'node:test';
import { URL } from 'node:url';
import { evaluate, read } from './cloudformation.mjs';

const MB = 1024 * 1024;
const text = (file) => readFileSync(file, 'utf8');
const template = read(text('deploy/aws/template.yaml'));
const { Resources: made, Parameters: parameters } = template;
const start = text('deploy/aws/start.sh');
const COMMIT = '0123456789abcdef0123456789abcdef01234567';
template.Mappings.Install.Files.Commit = COMMIT;

const TOOLS = {
  // Everything the server asks over the network.
  curl: `
out=/dev/stdout url= body=
while (( $# )); do
  case "$1" in
    -o) out=$2; shift ;;
    --data-binary) body=$2; shift ;;
    --data) echo "$2" >>"$W/told-google"; shift ;;
    http*) url=$1 ;;
  esac
  shift
done
echo "$url" >>"$W/asked"
case "$url" in
  https://signal.example/*)
    if [[ "$body" == @- ]]; then body=$(cat); fi
    [[ ! -e "$W/no-signal" ]] || exit 22
    printf '%s\\n' "$body" >>"$W/signals"
    ;;
  https://raw.githubusercontent.com/creatium-ai/creatium-lms/${COMMIT}/*)
    if [[ -s "$W/github-fails" ]]; then sed -i 1d "$W/github-fails"; exit 6; fi
    cat "$REPO/\${url#*/${COMMIT}/}" >"$out"
    ;;
  https://get.docker.com) echo "touch '$ROOT/docker'" ;;
  https://*.io/*) ! grep -qsF "\${url%/*}" "$W/no-certificate" || exit 35 ;;
  *) exit 7 ;;
esac`,
  docker: `
echo "$*" >>"$W/docker"
[[ -e "$ROOT/docker" ]] || exit 1
if [[ -s "$W/breaks-at" && "$*" == "$(<"$W/breaks-at")"* ]]; then
  rm "$W/breaks-at"
  [[ ! -e "$W/power-cut" ]] || pkill -KILL -s "$(ps -o sid= -p $$ | tr -d ' ')"
  kill -9 "$PPID"
fi
case "$*" in *' logs auth') echo 'LMS invite client applied.' ;; esac`,
  lsblk: `
if [[ -s "$W/disk-late" ]]; then sed -i 1d "$W/disk-late"; exit; fi
echo '/dev/nvme0n1 vol0aaaaaaaaaaaaaaaa'
echo "$W/disk/device vol0123456789abcdef0"`,
  // A mount is a link in its place, and what is on the disk is a folder.
  mountpoint: '[[ -L "$2" ]]',
  mount: `
case "$1" in
  */srv/open-lms) from=$W/disk/files ;;
  */opt/open-lms) from=$ROOT/srv/open-lms/app ;;
  */docker/volumes) from=$ROOT/srv/open-lms/volumes ;;
esac
grep -q " \${1#"$ROOT"} " "$ROOT/etc/fstab"
rmdir "$1"
ln -s "$from" "$1"`,
  systemctl: `
echo "$*" >>"$W/systemctl"
[[ "$1" != cat || -e "$ROOT/docker" ]]`,
  id: 'echo 0',
  df: `printf 'Avail\\n%s\\n' "$(cat "$W/free" 2>/dev/null || echo 27000000)"`,
  blockdev: '[[ "$1" == --getsize64 ]]; stat -c %s "$2"',
  'apt-get': 'exit 0',
  sleep: 'exit 0',
};

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));
function folder(name) {
  folders.push(mkdtempSync(path.join(tmpdir(), name)));
  return folders.at(-1);
}

/** A server with a data disk, as the template makes them. Both can be exchanged. */
function lab({ address = '203.0.113.7', copy = '', edit = (data) => data } = {}) {
  const work = folder('aws-');
  const at = (...parts) => path.join(work, ...parts);
  for (const part of ['tools', 'disk/files']) {
    mkdirSync(at(part), { recursive: true });
  }
  for (const [name, script] of Object.entries(TOOLS)) {
    writeFileSync(at('tools', name), `#!/bin/bash\nset -e\n${script}\n`);
    chmodSync(at('tools', name), 0o755);
  }
  writeFileSync(at('disk/device'), '');
  truncateSync(at('disk/device'), 16 * 1024 * 1024);
  const root = at('server');
  const boot = path.join(root, 'var/lib/cloud/scripts/per-boot/open-lms');
  let ip = address;

  const names = (more) => ({
    'AWS::Region': 'us-east-1',
    Address: ip,
    DataDisk: 'vol-0123456789abcdef0',
    ReadySignal: 'https://signal.example/arn%3Aaws?Expires=1&Signature=ab%2Bc%3D',
    Copy: copy,
    ...more,
  });
  const userData = () => edit(evaluate(template, made.LmsServer.Properties.UserData, names()));
  const run = (args, more) => {
    const r = spawnSync('bash', args, {
      encoding: 'utf8',
      timeout: 60_000,
      detached: true, // a power cut ends all of it, and nothing else
      env: {
        PATH: `${at('tools')}:${process.env.PATH}:/usr/sbin:/sbin`,
        HOME: work,
        W: work,
        ROOT: root,
        REPO: process.cwd(),
        OPEN_LMS_ROOT: root,
        ...more,
      },
    });
    return { ...r, log: r.stdout + r.stderr };
  };
  const lines = (file) => (existsSync(at(file)) ? text(at(file)).trim().split('\n') : []);
  const signals = () => lines('signals').map((line) => JSON.parse(line));

  return {
    at,
    run,
    lines,
    signals,
    userData,
    set: (file, content) => writeFileSync(at(file), content),
    has: (file) => text(path.join(root, file)),
    env: (key) => new RegExp(`^${key}=(.*)$`, 'm').exec(text(at('disk/files/app/.env')))?.[1],
    /** The first start of a new server. */
    first(more) {
      mkdirSync(path.dirname(boot), { recursive: true });
      mkdirSync(path.join(root, 'etc'));
      writeFileSync(path.join(root, 'etc/fstab'), 'LABEL=cloudimg-rootfs / ext4 defaults 0 1\n');
      writeFileSync(at('user-data'), userData().replaceAll('/var/lib/', `${root}/var/lib/`));
      return run([at('user-data')], more);
    },
    /** Every later start. The mounts are made again, as from /etc/fstab. */
    again: () => run([boot]),
    /** Another server with the same disk. */
    replace(newAddress = ip, newCopy = copy) {
      ip = newAddress;
      copy = newCopy;
      rmSync(root, { recursive: true });
      rmSync(at('signals'), { force: true });
      rmSync(at('docker'), { force: true });
    },
    outputs() {
      const [{ UniqueId, Data }] = signals();
      const wait = { 'LmsIsReady.Data': JSON.stringify({ [UniqueId]: Data }) };
      return evaluate(template, template.Outputs, names(wait));
    },
  };
}
const code = (server) => text(server.at('disk/files/setup-code'));

test('a new server installs the LMS, and the stack shows the link with its code', () => {
  const server = lab();
  const r = server.first();
  assert.equal(r.status, 0, r.log);
  assert.deepEqual(
    server.signals().map(({ Status }) => Status),
    ['SUCCESS'],
  );
  assert.match(code(server), /^[0-9a-f]{32}$/);
  const { SetupLink, WebAddress } = server.outputs();
  assert.equal(SetupLink.Value, `https://learn.203-0-113-7.sslip.io/admin#setup=${code(server)}`);
  assert.equal(WebAddress.Value, 'https://learn.203-0-113-7.sslip.io');
  assert.equal(server.env('SETUP_CODE'), code(server));
  // Asked last, so the stack is not complete before the setup page answers.
  const asked = server.lines('asked').slice(-2);
  assert.equal(asked[0], 'https://learn.203-0-113-7.sslip.io/admin');
  assert.match(asked[1], /^https:\/\/signal\.example\/arn%3Aaws\?Expires=1&Signature=ab%2Bc%3D$/);
});

test('the code stays out of logs, user data, events and all outputs except SetupLink', () => {
  const server = lab();
  const r = server.first();
  assert.ok(!r.log.includes(code(server)));
  assert.ok(!server.userData().includes(code(server)));
  const signals = server.signals();
  assert.equal(signals.length, 1);
  const [{ Data, ...event }] = signals;
  assert.equal(Data, `learn.203-0-113-7.sslip.io ${code(server)}`);
  assert.ok(!JSON.stringify(event).includes(code(server)));
  const { SetupLink, ...others } = server.outputs();
  assert.ok(SetupLink.Value.endsWith(`#setup=${code(server)}`));
  assert.ok(!JSON.stringify(others).includes(code(server)));
  assert.equal(statSync(server.at('disk/files/setup-code')).mode & 0o777, 0o600);
});

test('the readiness signal carries the hostname and code for the complete setup link', () => {
  const web = 'https://learn.203-0-113-7.sslip.io';
  const setupCode = '0123456789abcdef0123456789abcdef';
  const send = start.match(/^\s*tell SUCCESS .+$/m)[0];
  const result = spawnSync('bash', [], {
    input: `set -eu
web=${web}
SETUP_CODE=${setupCode}
tell() { printf '%s' "$3"; }
${send}`,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `${new URL(web).hostname} ${setupCode}`);
  const outputs = evaluate(template, template.Outputs, {
    'LmsIsReady.Data': JSON.stringify({ lms: result.stdout }),
  });
  assert.equal(outputs.SetupLink.Value, `${web}/admin#setup=${setupCode}`);
  assert.equal(outputs.WebAddress.Value, web);
});

test('a failed download retries the failure signal without logging the signed response', () => {
  const boot = lab().userData();
  const signal = boot.match(/^\s*curl .*"FAILURE".*$/m)[0];
  assert.match(signal, /--retry [1-9]/);
  assert.match(signal, /--retry-all-errors/);
  assert.match(signal, /-o \/dev\/null/);
});

test('nothing on AWS is reported to Google', () => {
  const server = lab();
  server.first();
  assert.ok(server.lines('asked').every((url) => !url.includes('google')));
});

test('it waits for a disk and for the internet that come late', () => {
  const server = lab();
  server.set('disk-late', 'x\n'.repeat(30));
  server.set('github-fails', 'x\n'.repeat(12));
  const r = server.first();
  assert.equal(r.status, 0, r.log);
  assert.equal(server.signals()[0].Status, 'SUCCESS');
});

test('without a file for its reports, server.sh tells Google every step, as before', () => {
  const server = lab();
  const app = server.at('server/opt/open-lms');
  mkdirSync(app, { recursive: true });
  const r = server.run(['deploy/one-click/server.sh'], {
    PUBLIC_IP: '203.0.113.7',
    SETUP_CODE: 'abcdefgh12345678',
    OPEN_LMS_DIR: app,
    OPEN_LMS_REF: COMMIT,
  });
  assert.equal(r.status, 0, r.log);
  assert.deepEqual(server.lines('told-google'), [
    'working Installing Docker',
    'working Getting the certificates for HTTPS',
    'working Downloading and starting the LMS',
    'working Waiting for sign-in',
    'ready https://learn.203-0-113-7.sslip.io',
  ]);
});

const failsWith = (server, reason) => {
  const r = server.first();
  assert.notEqual(r.status, 0, r.log);
  const [signal, ...more] = server.signals();
  assert.deepEqual(more, []);
  assert.equal(signal.Status, 'FAILURE');
  assert.match(signal.Reason, reason);
};

test('what went wrong is what the customer reads in the events', async (t) => {
  await t.test('no way to GitHub', () => {
    const server = lab();
    server.set('github-fails', 'x\n'.repeat(1000));
    failsWith(server, /could not download the installer from GitHub/);
  });
  await t.test('no way to GitHub after the first file', () => {
    const server = lab();
    server.set('github-fails', '');
    writeFileSync(
      server.at('tools/lsblk'),
      `${text(server.at('tools/lsblk'))}\nyes | head -1000 >"$W/github-fails"\n`,
    );
    failsWith(server, /Could not download the installer from GitHub/);
  });
  await t.test('no disk', () => {
    const server = lab();
    server.set('disk-late', 'x\n'.repeat(1000));
    failsWith(server, /data disk vol-0123456789abcdef0 did not appear/);
  });
  await t.test('no certificate', () => {
    const server = lab();
    server.set(
      'no-certificate',
      'https://learn.203-0-113-7.sslip.io\nhttps://learn.203-0-113-7.nip.io\n',
    );
    failsWith(server, /^No certificate arrived\./);
  });
  await t.test('an install that is killed', () => {
    const server = lab();
    server.set('breaks-at', 'compose pull');
    failsWith(server, /Its last step was: Downloading and starting the LMS\./);
  });
  await t.test('a step nobody thought of', () => {
    const server = lab();
    writeFileSync(server.at('tools/systemctl'), '#!/bin/bash\nexit 1\n');
    failsWith(server, /A step on the server did not work/);
  });
});

test('without sslip.io the link has the other name', () => {
  const server = lab();
  server.set('no-certificate', 'https://learn.203-0-113-7.sslip.io\n');
  assert.equal(server.first().status, 0);
  assert.equal(
    server.outputs().SetupLink.Value,
    `https://learn.203-0-113-7.nip.io/admin#setup=${code(server)}`,
  );
});

test('an install that a power cut stopped goes on at the next start', () => {
  const server = lab();
  server.set('breaks-at', 'compose up -d --wait');
  server.set('power-cut', '');
  assert.equal(server.first().signal, 'SIGKILL');
  assert.deepEqual(server.signals(), []);
  const before = [code(server), server.env('SERVICE_PASSWORD_DB')];
  const r = server.again();
  assert.equal(r.status, 0, r.log);
  assert.deepEqual([code(server), server.env('SERVICE_PASSWORD_DB')], before);
  assert.deepEqual(
    server.signals().map(({ Status }) => Status),
    ['SUCCESS'],
  );
});

test('the LMS on the system disk does not count as too little space at the next start', () => {
  const server = lab();
  server.set('breaks-at', 'compose up -d --wait');
  server.set('power-cut', '');
  server.first();
  server.set('free', '9000000'); // what the images leave
  const r = server.again();
  assert.equal(r.status, 0, r.log);
  assert.equal(server.signals()[0].Status, 'SUCCESS');
});

test('a server that is too small says so, also with the disk of another one', () => {
  const small = lab();
  small.set('free', '9000000');
  failsWith(small, /at least 15 GB of free disk space/);
  const server = lab();
  server.first();
  server.replace();
  server.set('free', '9000000');
  failsWith(server, /at least 15 GB of free disk space/);
});

test('a later start of a finished install changes nothing and tells the stack nothing', () => {
  const server = lab();
  server.first();
  const before = text(server.at('disk/files/app/.env'));
  const [fstab, runs] = [server.has('etc/fstab'), server.lines('docker').length];
  const r = server.again();
  assert.equal(r.status, 0, r.log);
  assert.equal(text(server.at('disk/files/app/.env')), before);
  assert.equal(server.has('etc/fstab'), fstab);
  assert.ok(
    server
      .lines('docker')
      .slice(runs)
      .every((call) => !/ (up|pull)/.test(call)),
  );
  assert.equal(server.signals().length, 1);
});

test('a stack that could not be told is told at the next start', () => {
  const server = lab();
  server.set('no-signal', '');
  server.first();
  rmSync(server.at('no-signal'));
  server.again();
  assert.equal(server.signals()[0].Status, 'SUCCESS');
});

test('a new server goes on with the LMS on the old disk, at the same address', () => {
  const server = lab();
  // The address must stay the one people know, also when it is the second choice.
  server.set('no-certificate', 'https://learn.203-0-113-7.sslip.io\n');
  server.first();
  const before = [code(server), server.env('SERVICE_PASSWORD_DB'), server.env('SERVICE_URL_WEB')];
  rmSync(server.at('no-certificate'));
  server.replace();
  const r = server.first();
  assert.equal(r.status, 0, r.log);
  assert.deepEqual(
    [code(server), server.env('SERVICE_PASSWORD_DB'), server.env('SERVICE_URL_WEB')],
    before,
  );
  assert.ok(server.lines('docker').some((call) => call.startsWith('compose up -d --wait')));
  assert.match(server.outputs().WebAddress.Value, /nip\.io$/);
});

test('a copy put back in another stack gets names for its new address', () => {
  const server = lab();
  server.first();
  const password = server.env('SERVICE_PASSWORD_DB');
  server.replace('198.51.100.9');
  const r = server.first();
  assert.equal(r.status, 0, r.log);
  assert.equal(server.env('SERVICE_PASSWORD_DB'), password);
  assert.equal(server.env('SERVICE_URL_WEB'), 'https://learn.198-51-100-9.sslip.io');
  assert.equal(server.env('SERVICE_URL_AUTH'), 'https://auth.198-51-100-9.sslip.io');
  assert.equal(server.outputs().WebAddress.Value, 'https://learn.198-51-100-9.sslip.io');
});

test('the address outlives any number of servers that fail', () => {
  for (const [name, web] of [
    ['the second choice', 'https://learn.203-0-113-7.nip.io'],
    ['an own domain', 'https://learn.example.org'],
  ]) {
    const server = lab();
    writeFileSync(
      server.at('tools/curl'),
      text(server.at('tools/curl')).replace('https://*.io/*', 'https://*.io/*|https://*.org/*'),
    );
    server.set('no-certificate', 'https://learn.203-0-113-7.sslip.io\n');
    server.first();
    rmSync(server.at('no-certificate'));
    const settings = server.at('disk/files/app/.env');
    writeFileSync(settings, text(settings).replaceAll('https://learn.203-0-113-7.nip.io', web));
    writeFileSync(server.at('disk/files/app/ready'), `${web}\n`);
    for (const step of ['compose up -d --no-deps', 'compose pull', 'compose up -d --wait']) {
      server.replace();
      server.set('breaks-at', step);
      failsWith(server, /The install stopped/);
    }
    server.replace();
    const r = server.first();
    assert.equal(r.status, 0, r.log);
    assert.equal(server.env('SERVICE_URL_WEB'), web, name);
    assert.equal(server.outputs().WebAddress.Value, web, name);
  }
});

test('a copy gets names for its new address, also after a server that fails', () => {
  const server = lab();
  server.first();
  for (const _ of [1, 2]) {
    server.replace('198.51.100.9');
    server.set('breaks-at', 'compose pull');
    failsWith(server, /The install stopped/);
  }
  server.replace();
  // The second choice is still open: nobody knows this address yet.
  server.set('no-certificate', 'https://learn.198-51-100-9.sslip.io\n');
  assert.equal(server.first().status, 0);
  assert.equal(server.env('SERVICE_URL_WEB'), 'https://learn.198-51-100-9.nip.io');
});

test('the LMS is of the same commit as its files, also on the disk of an older one', () => {
  const server = lab();
  server.first();
  assert.equal(server.env('OPEN_LMS_VERSION'), COMMIT);
  const settings = server.at('disk/files/app/.env');
  writeFileSync(settings, text(settings).replace(COMMIT, 'an-older-one'));
  server.replace();
  assert.equal(server.first().status, 0);
  assert.equal(server.env('OPEN_LMS_VERSION'), COMMIT);
});

test('without a version server.sh takes the newest LMS, and keeps the one it has', () => {
  const server = lab();
  const app = server.at('server/opt/open-lms');
  mkdirSync(app, { recursive: true });
  const run = (more) =>
    server.run(['deploy/one-click/server.sh'], {
      PUBLIC_IP: '203.0.113.7',
      SETUP_CODE: 'abcdefgh12345678',
      OPEN_LMS_DIR: app,
      OPEN_LMS_REF: COMMIT,
      ...more,
    });
  const version = () => /^OPEN_LMS_VERSION=(.*)$/m.exec(text(path.join(app, '.env')))[1];
  assert.equal(run().status, 0);
  assert.equal(version(), 'main');
  rmSync(path.join(app, 'ready'));
  const settings = path.join(app, '.env');
  writeFileSync(settings, text(settings).replace('VERSION=main', 'VERSION=v1.2.3'));
  assert.equal(run().status, 0);
  assert.equal(version(), 'v1.2.3');
});

const COPY = 'snap-0123456789abcdef0';
test('a copy without an LMS is said to be one, and nothing on it changes', async (t) => {
  await t.test('an empty one', () => {
    const server = lab({ copy: COPY });
    failsWith(server, /^The copy snap-0123456789abcdef0 holds no finished LMS\./);
    assert.equal(statSync(server.at('disk/device')).blocks, 0);
    assert.deepEqual(readdirSync(server.at('disk/files')), []);
  });
  await t.test('one of an install that failed late', () => {
    const server = lab();
    server.set(
      'no-certificate',
      'https://learn.203-0-113-7.sslip.io\nhttps://learn.203-0-113-7.nip.io\n',
    );
    failsWith(server, /^No certificate arrived/);
    rmSync(server.at('no-certificate'));
    server.replace('198.51.100.9', COPY);
    failsWith(server, /^The copy snap-0123456789abcdef0 holds no finished LMS\./);
  });
  await t.test('one of an install that failed early', () => {
    const server = lab({ copy: COPY });
    spawnSync('mkfs.ext4', ['-q', server.at('disk/device')], {
      env: { PATH: `${process.env.PATH}:/usr/sbin:/sbin` },
    });
    failsWith(server, /^The copy snap-0123456789abcdef0 holds no finished LMS\./);
    assert.deepEqual(readdirSync(server.at('disk/files')), []);
  });
});

test('a copy made at any moment after the first success counts as an LMS', () => {
  for (const address of ['203.0.113.7', '198.51.100.9']) {
    const server = lab();
    server.first();
    server.replace(address);
    // Before every command of start.sh and server.sh, a look at what a copy would have.
    server.set(
      'look',
      `case "\${0##*/}" in start.sh | server.sh)
  look() {
    echo x >>"$W/looks"
    [[ -e "$W/disk/files/app/ready" || -s "$W/disk/files/names" ]] || echo "$1" >>"$W/unproven"
  }
  set -T
  trap 'look "$BASH_COMMAND"' DEBUG ;;
esac
`,
    );
    const r = server.first({ BASH_ENV: server.at('look') });
    assert.equal(r.status, 0, r.log);
    assert.ok(server.lines('looks').length > 200);
    assert.deepEqual(server.lines('unproven'), []);
  }
});

test('a power cut does not leave the disk with half of what it needs', () => {
  const server = lab();
  writeFileSync(server.at('tools/sync'), '#!/bin/bash\necho "${*##*/}" >>"$W/synced"\n');
  chmodSync(server.at('tools/sync'), 0o755);
  server.first();
  assert.deepEqual(server.lines('synced'), ['.env', 'ready']);
  server.replace();
  server.first();
  assert.deepEqual(server.lines('synced').slice(2), ['names.new', '.env', 'ready']);
});

const settingsOf = (server) =>
  Object.fromEntries(
    text(server.at('disk/files/app/.env'))
      .trim()
      .split('\n')
      .map((line) => /^([^=]+)=(.*)$/.exec(line).slice(1)),
  );
const SECRETS = [
  'SERVICE_PASSWORD_DB',
  'SERVICE_PASSWORD_FILES',
  'SERVICE_PASSWORD_KEYCLOAK',
  'SERVICE_PASSWORD_FIRSTADMIN',
  'SERVICE_PASSWORD_INVITES',
  'SERVICE_REALBASE64_INSTALLKEY',
  'LTI_KEY_ENCRYPTION_KEY',
];

test('a secret that is newer than the LMS on the disk is made, and the others stay', () => {
  for (const left of ['', 'LTI_KEY_ENCRYPTION_KEY=\n']) {
    const server = lab();
    server.first();
    const before = settingsOf(server);
    const settings = server.at('disk/files/app/.env');
    writeFileSync(settings, text(settings).replace(/^LTI_KEY_ENCRYPTION_KEY=.*\n/m, left));
    server.set('disk/files/app/secrets-made', SECRETS.slice(0, -1).join('\n'));
    server.replace();
    const r = server.first();
    assert.equal(r.status, 0, r.log);
    const now = settingsOf(server);
    assert.match(now.LTI_KEY_ENCRYPTION_KEY, /^.{40,}$/);
    assert.deepEqual({ ...now, LTI_KEY_ENCRYPTION_KEY: before.LTI_KEY_ENCRYPTION_KEY }, before);
    // From now on it is one that must not get lost.
    assert.deepEqual(text(server.at('disk/files/app/secrets-made')).trim().split('\n'), SECRETS);
    writeFileSync(settings, text(settings).replace(/^LTI_KEY_ENCRYPTION_KEY=.*\n/m, ''));
    server.replace();
    failsWith(server, /have lost LTI_KEY_ENCRYPTION_KEY/);
  }
});

test('a lost secret is never made again, because the data needs the old one', () => {
  for (const name of SECRETS) {
    const server = lab();
    server.first();
    const settings = server.at('disk/files/app/.env');
    const damaged = text(settings).replace(new RegExp(`^${name}=.*\n`, 'm'), '');
    writeFileSync(settings, damaged);
    server.set('disk/files/app/secrets-made', ''); // as it was before it had a list
    server.replace();
    failsWith(server, new RegExp(`have lost ${name},`));
    assert.equal(text(settings), damaged);
  }
  const server = lab();
  server.first();
  rmSync(server.at('disk/files/app/.env'));
  server.replace();
  failsWith(server, /have lost SERVICE_PASSWORD_DB,/);
});

test('server.sh makes every secret that the compose file asks for', () => {
  const asked = text('deploy/one-click/docker-compose.yml').matchAll(
    /SERVICE_(?:PASSWORD|REALBASE64|BASE64|HEX|USER)_\w+/g,
  );
  const server = lab();
  server.first();
  const have = settingsOf(server);
  assert.deepEqual(
    [...asked].map(([name]) => name).filter((name) => !have[name]),
    [],
  );
});

test('a test on AWS can take the images of another commit, by hand', () => {
  const server = lab({
    edit: (data) => data.replace('export ', "export OPEN_LMS_VERSION='other' "),
  });
  const r = server.first();
  assert.equal(r.status, 0, r.log);
  assert.equal(server.env('OPEN_LMS_VERSION'), 'other');
});

test('a copy with an LMS goes on with it, at every start', () => {
  const server = lab();
  server.first();
  const password = server.env('SERVICE_PASSWORD_DB');
  server.replace('198.51.100.9', COPY);
  const r = server.first();
  assert.equal(r.status, 0, r.log);
  assert.equal(server.again().status, 0);
  assert.equal(server.env('SERVICE_PASSWORD_DB'), password);
});

/** A disk as AWS makes it when it is encrypted: what was never written reads as random bytes. */
function randomDisk(server, size) {
  const disk = server.at('disk/device');
  const file = openSync(disk, 'w');
  for (let at = 0; at < size; at += MB) {
    writeSync(file, randomBytes(MB), 0, MB, at);
  }
  closeSync(file);
  return disk;
}

const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

test('a new disk is formatted, whether it reads as zeros or as random bytes', () => {
  const zeros = lab();
  truncateSync(zeros.at('disk/device'), 600 * MB);
  const random = lab();
  randomDisk(random, 600 * MB);
  for (const server of [zeros, random]) {
    const r = server.first();
    assert.equal(r.status, 0, r.log);
  }
});

test('a disk of random bytes made from a copy is not formatted', () => {
  const server = lab({ copy: COPY });
  const disk = randomDisk(server, 16 * MB);
  const before = digest(disk);
  failsWith(server, /^The copy snap-0123456789abcdef0 holds no finished LMS\./);
  assert.equal(digest(disk), before);
});

test('an LMS disk that lost its start is not formatted', () => {
  // The second time the first spare copy is gone too.
  for (const lost of [[0], [0, 128 * MB]]) {
    const server = lab();
    const disk = server.at('disk/device');
    truncateSync(disk, 600 * MB);
    spawnSync('mkfs.ext4', ['-q', disk], {
      env: { PATH: `${process.env.PATH}:/usr/sbin:/sbin` },
    });
    const file = openSync(disk, 'r+');
    for (const at of lost) {
      writeSync(file, randomBytes(MB), 0, MB, at);
    }
    closeSync(file);
    const before = digest(disk);
    failsWith(server, /holds something else than an LMS/);
    assert.equal(digest(disk), before);
  }
});

test('a disk with something known on it is never formatted', () => {
  const server = lab();
  const disk = server.at('disk/device');
  spawnSync('mkswap', [disk], { env: { PATH: `${process.env.PATH}:/usr/sbin:/sbin` } });
  const before = digest(disk);
  failsWith(server, /holds something else than an LMS/);
  assert.equal(digest(disk), before);
});

test('Docker only starts with the data disk in place', () => {
  const server = lab();
  server.first();
  assert.match(
    server.has('etc/systemd/system/docker.service.d/open-lms.conf'),
    /^RequiresMountsFor=\/opt\/open-lms \/var\/lib\/docker\/volumes$/m,
  );
  const places = server.has('etc/fstab').trim().split('\n').slice(1);
  assert.match(places[0], /^UUID=[0-9a-f-]{36} \/srv\/open-lms ext4 defaults,nofail 0 2$/);
  assert.deepEqual(
    places.slice(1).map((line) => line.split(' ').slice(0, 4).join(' ')),
    [
      '/srv/open-lms/app /opt/open-lms none bind,nofail',
      '/srv/open-lms/volumes /var/lib/docker/volumes none bind,nofail',
    ],
  );
});

test("the server's script runs nothing when its download breaks off", () => {
  const r = spawnSync('bash', [], { input: start.slice(0, -6), encoding: 'utf8' });
  assert.equal(r.stdout + r.stderr, '');
});

test('the user data fits, with room to spare', () => {
  assert.ok(lab().userData().length < 8000);
});

const properties = (name) => made[name].Properties;
const choose = (Server, more) => ({
  Plan: 'Free plan',
  Zone: '',
  Terminal: 'No',
  Copy: '',
  Server,
  ...more,
});
const isMade = (name, chosen) => {
  const { Condition } = made[name];
  return !Condition || evaluate(template, template.Conditions[Condition], chosen);
};

test('without a choice it takes the server that the free plan allows', () => {
  const type = (Plan) =>
    evaluate(template, properties('LmsServer').InstanceType, choose('Running', { Plan }));
  assert.equal(parameters.Plan.Default, 'Free plan');
  assert.equal(type('Free plan'), 'c7i-flex.large');
  assert.equal(type('Paid plan'), 't3.medium');
});

test('only the web is open, and the disks are encrypted', () => {
  assert.deepEqual(
    properties('Firewall').SecurityGroupIngress.map((rule) => [
      rule.IpProtocol,
      rule.FromPort,
      rule.ToPort,
    ]),
    [
      ['tcp', 80, 80],
      ['tcp', 443, 443],
      ['udp', 443, 443],
    ],
  );
  const { MetadataOptions, BlockDeviceMappings } = properties('LmsServer');
  assert.equal(MetadataOptions.HttpTokens, 'required');
  assert.equal(BlockDeviceMappings[0].Ebs.Encrypted, true);
  assert.equal(properties('DataDisk').Encrypted, true);
});

test('the server has no rights in the account unless a terminal is asked for', () => {
  assert.equal(parameters.Terminal.Default, 'No');
  assert.equal(isMade('TerminalRole', choose('Running')), false);
  assert.equal(isMade('TerminalProfile', choose('Running')), false);
  const policies = [made.DailyCopiesRole, made.TerminalRole].flatMap(({ Properties }) =>
    Properties.Policies.flatMap(({ PolicyDocument }) => PolicyDocument.Statement),
  );
  const actions = policies.flatMap(({ Action }) => Action);
  assert.ok(actions.every((action) => !action.includes('*')));
});

test('the daily copies are of the data disk, and stay for 14 days', () => {
  const { PolicyDetails } = properties('DailyCopies');
  assert.deepEqual(PolicyDetails.Schedules[0].RetainRule, { Interval: 14, IntervalUnit: 'DAYS' });
  const [target] = PolicyDetails.TargetTags;
  assert.ok(properties('DataDisk').Tags.some(({ Key }) => Key === target.Key));
  assert.equal(made.DataDisk.DeletionPolicy, 'Snapshot');
});

test('the server can go without its data, and the address always stays', () => {
  const kept = (server) =>
    ['LmsServer', 'LmsIsReady', 'ReadySignal', 'DataDisk', 'Address', 'NetworkCard'].filter(
      (name) => isMade(name, choose(server)),
    );
  assert.equal(kept('Running').length, 6);
  assert.deepEqual(kept('Removed'), ['DataDisk', 'Address', 'NetworkCard']);
  assert.deepEqual(kept('Removed with its disk'), ['Address', 'NetworkCard']);
});

test('the system disk has room for the images, and a set copy is left alone', () => {
  assert.equal(properties('LmsServer').BlockDeviceMappings[0].Ebs.VolumeSize, 30);
  assert.match(parameters.Copy.Description, /Leave it as it is afterwards/);
});

test('every region has its own image', () => {
  const images = Object.values(template.Mappings.Regions).map(({ Image }) => Image);
  assert.ok(images.every((image) => /^ami-[0-9a-f]{17}$/.test(image)));
  assert.equal(new Set(images).size, images.length);
});

test('every region that AWS gives a new account has an image', () => {
  // docs.aws.amazon.com/accounts/latest/reference/project-regions.html, 25 December 2026
  const given = [
    'us-east-2',
    'eu-west-1',
    'eu-west-2',
    'eu-north-1',
    'ap-south-1',
    'ap-northeast-1',
    'ap-southeast-2',
  ];
  assert.deepEqual(
    given.filter((region) => !template.Mappings.Regions[region]),
    [],
  );
});

const guide = text('apps/web/app/_site/docs/guides/aws.md');

test('the launch link is in the guide and nowhere else, and fills in what the template has', () => {
  const link = /https:\/\/[^)\s]*#\/stacks\/create\/review\?[^)\s]*/;
  const { host, pathname, search, hash } = new URL(link.exec(guide)[0]);
  // Without a region: a new account has one of its own, and AWS refuses a link to another.
  assert.deepEqual(
    [host, pathname, search],
    ['console.aws.amazon.com', '/cloudformation/home', ''],
  );
  assert.ok(!guide.includes('region='));
  const asked = new URL(hash.slice(1), 'https://aws').searchParams;
  assert.match(asked.get('templateURL'), /^https:\/\/[^/]+\.s3\.us-east-1\.amazonaws\.com\/\S+$/);
  assert.match(asked.get('stackName'), /^[a-zA-Z][a-zA-Z0-9-]*$/);
  for (const [key, value] of asked) {
    if (key.startsWith('param_')) {
      assert.ok(parameters[key.slice(6)].AllowedValues.includes(value), key);
    }
  }
  const others = ['README.md', 'apps/web/app/_site/landing.html']
    .concat(readdirSync('docs').map((file) => `docs/${file}`))
    .filter((file) => file.endsWith('.md') || file.endsWith('.html'));
  assert.deepEqual(
    others.filter((file) => link.test(text(file))),
    [],
  );
});

test('the guide calls the choices what the template calls them', () => {
  const said = [
    ...parameters.Plan.AllowedValues,
    ...parameters.Server.AllowedValues,
    ...Object.values(template.Metadata['AWS::CloudFormation::Interface'].ParameterLabels)
      .map((label) => label.default)
      .filter((label) => /^(Server|Start|Space|Availability|Open)/.test(label)),
  ];
  assert.deepEqual(
    said.filter((words) => !guide.includes(`**${words}**`)),
    [],
  );
});

test('the public copy of the template has a commit in it that is on main and has its images', () => {
  const work = folder('pin-');
  for (const part of ['deploy/aws', 'deploy/one-click']) {
    cpSync(part, path.join(work, part), { recursive: true });
  }
  const git = (...args) =>
    spawnSync('git', ['-C', work, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      encoding: 'utf8',
    }).stdout.trim();
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'x');
  // The registry: a token for each image, and the images that are there.
  const tools = folder('pin-tools-');
  const images = path.join(tools, 'images');
  writeFileSync(
    path.join(tools, 'curl'),
    `#!/bin/bash
url=\${!#}
case "$url" in
  https://ghcr.io/token?scope=repository:creatium-ai/open-lms-*:pull) echo '{"token":"t"}' ;;
  https://ghcr.io/v2/*) [[ "$*" == *'Bearer t'* ]] && grep -qxF "\${url#https://ghcr.io/v2/}" '${images}' ;;
  *) exit 6 ;;
esac
`,
  );
  chmodSync(path.join(tools, 'curl'), 0o755);
  writeFileSync(images, '');
  const pin = () => {
    const r = spawnSync('bash', ['deploy/aws/pin.sh'], {
      cwd: work,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${tools}:${process.env.PATH}` },
    });
    assert.equal(r.status === 0, r.stderr === '', r.stderr);
    assert.equal(r.status === 0, r.stdout !== '', 'a template that must not be used');
    return r;
  };
  const publish = (commit, names) =>
    writeFileSync(
      images,
      names.map((name) => `creatium-ai/open-lms-${name}/manifests/${commit}\n`).join(''),
    );
  const all = ['files', 'api', 'keycloak', 'web'];
  assert.match(pin().stderr, /is not on main at GitHub yet/);
  const commit = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', commit);
  for (const missing of all) {
    publish(
      commit,
      all.filter((name) => name !== missing),
    );
    assert.match(pin().stderr, new RegExp(`no open-lms-${missing} image`));
  }
  publish(commit, all);
  const pinned = read(pin().stdout);
  assert.equal(pinned.Mappings.Install.Files.Commit, commit);
  assert.deepEqual(pinned.Resources, read(text('deploy/aws/template.yaml')).Resources);

  // Someone writes the line in the template in another way.
  const file = path.join(work, 'deploy/aws/template.yaml');
  writeFileSync(file, text(file).replace("Commit: 'main'", 'Commit: main'));
  assert.match(pin().stderr, /has changes that are not in a commit/);
  git('commit', '-qam', 'y');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  publish(git('rev-parse', 'HEAD'), all);
  assert.match(pin().stderr, /commit did not get into the template/);
});
