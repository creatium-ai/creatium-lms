import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { settings } from '../../deploy/one-container/start.mjs';

const secret = () => randomBytes(32).toString('hex');
const env = {
  APP_SECRET: secret(),
  BOOTSTRAP_ADMIN_EMAIL: 'first@example.test',
  PUBLIC_URL: 'https://learn.example.org/',
  DATABASE_URL: `postgres://lms:${secret()}@db:5432/lms?sslmode=require`,
};

test('one key gives each service a different, stable secret', () => {
  const { api, keycloak, files, web, caddy } = settings(env);
  const values = (input) => {
    const { keycloak, files } = settings(input);
    return [
      keycloak.KC_BOOTSTRAP_ADMIN_PASSWORD,
      keycloak.SIGN_IN_ACCOUNTS_CLIENT_SECRET,
      files.S3_SECRET_ACCESS_KEY,
      keycloak.FIRST_ADMIN_PASSWORD,
    ];
  };
  const keys = values(env);
  assert.equal(new Set(keys).size, 4);
  assert.deepEqual(keys, values({ ...env, PUBLIC_URL: 'https://new.example.org' }));
  const changed = values({ ...env, APP_SECRET: secret() });
  for (const [i, value] of keys.entries()) {
    assert.match(value, /^[a-f0-9]{64}$/);
    assert.notEqual(value, changed[i]);
  }
  assert.equal(keys[3], createHmac('sha256', env.APP_SECRET).update('first-admin').digest('hex'));
  assert.equal(api.SIGN_IN_ACCOUNTS_CLIENT_SECRET, keycloak.SIGN_IN_ACCOUNTS_CLIENT_SECRET);
  assert.equal(api.SIGN_IN_ACCOUNTS_CLIENT_ID, keycloak.SIGN_IN_ACCOUNTS_CLIENT_ID);
  assert.equal(api.S3_SECRET_ACCESS_KEY, files.S3_SECRET_ACCESS_KEY);
  assert.equal(api.BOOTSTRAP_ADMIN_EMAIL, keycloak.BOOTSTRAP_ADMIN_EMAIL);
  for (const child of [api, keycloak, files, web, caddy]) assert.ok(!child.APP_SECRET);
  for (const child of [web, caddy, files]) assert.ok(!child.DATABASE_URL);
  const password = secret();
  assert.equal(
    settings({ ...env, FIRST_ADMIN_PASSWORD: password }).keycloak.FIRST_ADMIN_PASSWORD,
    password,
  );
});

test('without a key, the random database password stands in for it', () => {
  const { APP_SECRET: _, ...without } = env;
  const { api, keycloak, web } = settings(without);
  assert.equal(api.SIGN_IN_ACCOUNTS_CLIENT_SECRET, keycloak.SIGN_IN_ACCOUNTS_CLIENT_SECRET);
  const first = keycloak.FIRST_ADMIN_PASSWORD;
  assert.match(first, /^[a-f0-9]{64}$/);
  // The host may change the address or the options, not the password.
  const moved = without.DATABASE_URL.replace('@db:5432', '@other:25060');
  assert.equal(settings({ ...without, DATABASE_URL: moved }).keycloak.FIRST_ADMIN_PASSWORD, first);
  const other = `postgres://lms:${secret()}@db/lms`;
  assert.notEqual(
    settings({ ...without, DATABASE_URL: other }).keycloak.FIRST_ADMIN_PASSWORD,
    first,
  );
  assert.notEqual(first, settings(env).keycloak.FIRST_ADMIN_PASSWORD);
  assert.ok(!web.DATABASE_URL);
  // One a person may have chosen could be guessed.
  const short = 'postgres://lms:easy-to-guess@db/lms';
  assert.throws(() => settings({ ...without, DATABASE_URL: short }), /APP_SECRET/);
});

test('the first login can be turned off after setup', () => {
  const { api, keycloak } = settings({ ...env, BOOTSTRAP_ADMIN_EMAIL: 'off' });
  assert.ok(!api.BOOTSTRAP_ADMIN_EMAIL && !keycloak.BOOTSTRAP_ADMIN_EMAIL);
  assert.ok(!keycloak.FIRST_ADMIN_PASSWORD);
});

test('only the API and Keycloak receive the optional mail settings', () => {
  const mail = {
    SMTP_HOST: 'smtp.example.org',
    SMTP_PORT: '587',
    SMTP_USER: 'mailer',
    SMTP_PASSWORD: ` ${secret()} `,
    SMTP_SECURE: 'false',
    MAIL_FROM: 'Trial <no-reply@example.org>',
  };
  const off = settings(env);
  const { api, keycloak, web, files, caddy } = settings({ ...env, ...mail });
  for (const [name, value] of Object.entries(mail)) {
    assert.equal(api[name], value);
    assert.equal(keycloak[name], value);
    for (const child of [off.api, off.keycloak, web, files, caddy]) {
      assert.equal(child[name], undefined);
    }
  }
});

test('the web app gets both logos and shares its name with the API and Keycloak', () => {
  const brand = {
    LMS_NAME: 'Trial',
    LMS_ICON: '/mark.png',
    LMS_LOGO: '/white.svg',
    LMS_LOGO_ON_LIGHT: '/dark.svg',
  };
  const { web, api, keycloak } = settings({ ...env, ...brand });
  for (const [name, value] of Object.entries(brand)) assert.equal(web[name], value);
  assert.equal(api.LMS_NAME, brand.LMS_NAME);
  assert.equal(keycloak.LMS_NAME, brand.LMS_NAME);
  assert.equal(keycloak.LMS_ICON, brand.LMS_ICON);
});

test('the web app gets the front page settings, which are off when left out', () => {
  const page = {
    LMS_FRONT_PAGE: 'true',
    LMS_FRONT_PAGE_MARK: '/mark.svg',
    LMS_FRONT_PAGE_LINK: 'https://example.org',
    LMS_HOSTED_PRICE: '$3 per learner per year',
  };
  const { web } = settings({ ...env, ...page });
  for (const [name, value] of Object.entries(page)) {
    assert.equal(web[name], value);
    assert.equal(settings(env).web[name], undefined);
  }
});

test('the sign-in words, the emailed code and the one-time code reach the services that use them', () => {
  const off = settings(env);
  assert.equal(off.api.REQUIRE_ADMIN_MFA, 'false');
  assert.equal(off.keycloak.REQUIRE_ADMIN_MFA, 'false');
  const words = { LMS_SIGN_IN_TITLE: 'Hello', LMS_SIGN_IN_TEXT: 'Learn here.' };
  const { api, keycloak, web } = settings({
    ...env,
    ...words,
    LMS_EMAIL_CODE: 'true',
    REQUIRE_ADMIN_MFA: 'true',
  });
  for (const [name, value] of Object.entries(words)) {
    assert.equal(keycloak[name], value);
    assert.equal(web[name], value);
  }
  assert.equal(keycloak.LMS_EMAIL_CODE, 'true');
  assert.equal(api.REQUIRE_ADMIN_MFA, 'true');
  assert.equal(keycloak.REQUIRE_ADMIN_MFA, 'true');
});

test('the API and Keycloak agree on codes for invited people, and both sign-in pages get the logo', () => {
  const own = { LMS_INVITE_EMAIL_CODE: 'true', LMS_LOGO: '/white.svg' };
  const { api, keycloak, web } = settings({ ...env, ...own });
  assert.equal(api.LMS_INVITE_EMAIL_CODE, 'true');
  assert.equal(keycloak.LMS_INVITE_EMAIL_CODE, 'true');
  assert.equal(keycloak.LMS_LOGO, web.LMS_LOGO);
  assert.equal(keycloak.LMS_LOGO, '/white.svg');
});

test('the key for saved AI provider keys is 32 bytes, stable, and the API is its only reader', () => {
  const { api, keycloak, web } = settings(env);
  assert.equal(Buffer.from(api.CONNECTOR_SECRETS_KEY, 'base64').length, 32);
  assert.equal(api.CONNECTOR_SECRETS_KEY, settings(env).api.CONNECTOR_SECRETS_KEY);
  for (const child of [keycloak, web]) assert.ok(!child.CONNECTOR_SECRETS_KEY);
  const own = randomBytes(32).toString('base64');
  assert.equal(settings({ ...env, CONNECTOR_SECRETS_KEY: own }).api.CONNECTOR_SECRETS_KEY, own);
});

test('bad settings stop before startup and errors contain no input values', () => {
  for (const [name, value] of [
    ['PUBLIC_URL', ''],
    ['PUBLIC_URL', 'http://learn.example.org'],
    ['PUBLIC_URL', 'https://learn.example.org/path'],
    ['PUBLIC_URL', 'https://user:password@learn.example.org'],
    ['PUBLIC_URL', 'https://one.example.org\nimport something'],
    ['DATABASE_URL', ''],
    ['DATABASE_URL', 'https://learn.example.org'],
    ['DATABASE_URL', 'postgres://db/lms'],
    ['DATABASE_URL', 'postgres://a:b@db/'],
    ['DATABASE_URL', 'postgres://a:b%00c@db/lms'],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '8080\n}'],
    ['APP_SECRET', 'short'],
    ['BOOTSTRAP_ADMIN_EMAIL', ''],
    ['BOOTSTRAP_ADMIN_EMAIL', 'invalid'],
    ['FIRST_ADMIN_PASSWORD', 'too-short'],
    ['FIRST_ADMIN_PASSWORD', 'quotes"are"unsafe'],
  ]) {
    assert.throws(
      () => settings({ ...env, [name]: value }),
      (error) => {
        assert.match(error.message, new RegExp(name));
        for (const input of [env.APP_SECRET, env.DATABASE_URL, value]) {
          if (input.length > 1) assert.ok(!error.message.includes(input), name);
        }
        return true;
      },
    );
  }
});

test('the public issuer includes /auth and backchannel calls stay on loopback', () => {
  for (const host of [
    { KOYEB_PUBLIC_DOMAIN: 'learn.example.org' },
    { FLY_APP_NAME: 'trial' },
    { HEROKU_APP_DEFAULT_DOMAIN_NAME: 'trial.example.org' },
  ]) {
    const { web } = settings({ ...env, PUBLIC_URL: '', ...host });
    const domain = host.FLY_APP_NAME ? 'trial.fly.dev' : Object.values(host)[0];
    assert.equal(web.LMS_WEB_URL, `https://${domain}`);
  }
  const { api, web, keycloak } = settings({
    ...env,
    FLY_APP_NAME: 'trial',
    OIDC_ISSUER: 'https://old.example.org/realms/old',
    SIGN_IN_ACCOUNTS_REALM: 'old',
  });
  assert.ok(!api.OIDC_ISSUER);
  assert.equal(api.SIGN_IN_ACCOUNTS_REALM, 'lms');
  assert.equal(api.LMS_API_BIND_HOST, '127.0.0.1');
  assert.equal(api.MIGRATE_ON_START, 'true');
  assert.equal(api.DB_EXTRA_SCHEMAS, 'keycloak');
  assert.equal(keycloak.KC_DB_SCHEMA, 'keycloak');
  assert.equal(keycloak.KC_HTTP_RELATIVE_PATH, '/auth');
  assert.equal(keycloak.KC_HOSTNAME, 'https://learn.example.org/auth');
  for (const app of [api, web]) {
    assert.equal(app.KEYCLOAK_PUBLIC_URL, keycloak.KC_HOSTNAME);
    assert.equal(app.LMS_WEB_URL, 'https://learn.example.org');
  }
  const local = `http://127.0.0.1:${keycloak.KC_HTTP_PORT}/auth`;
  assert.equal(api.SIGN_IN_ACCOUNTS_URL, local);
  assert.equal(web.OIDC_INTERNAL_ISSUER, local + '/realms/lms');
  assert.equal(api.OIDC_JWKS_URL, web.OIDC_INTERNAL_ISSUER + '/protocol/openid-connect/certs');
  assert.equal(web.API_BASE_URL, 'http://127.0.0.1:' + api.PORT);
});

test('PostgreSQL TLS settings reach both clients and credentials stay out of the JDBC URL', () => {
  for (const mode of ['require', 'disable', 'verify-full']) {
    const url = `postgresql://user:p%40ss%2Fword@db:25060/lms?sslmode=${mode}&connectTimeout=5`;
    const { api, keycloak } = settings({ ...env, DATABASE_URL: url, PGSSLMODE: 'require' });
    const pg = new URL(api.DATABASE_URL);
    assert.equal(pg.searchParams.get('sslmode'), mode);
    assert.equal(pg.searchParams.get('uselibpqcompat'), mode === 'require' ? 'true' : null);
    assert.equal(keycloak.KC_DB_USERNAME, 'user');
    assert.equal(keycloak.KCRAW_DB_PASSWORD, 'p@ss/word');
    assert.ok(
      keycloak.KC_DB_URL.startsWith(
        `jdbc:postgresql://db:25060/lms?sslmode=${mode}&connectTimeout=5`,
      ),
    );
    assert.ok(!keycloak.KC_DB_URL.includes('uselibpqcompat'));
  }
  const { api, keycloak } = settings({
    ...env,
    DATABASE_URL: env.DATABASE_URL.split('?')[0],
    PGSSLMODE: 'require',
  });
  assert.match(api.DATABASE_URL, /sslmode=require/);
  assert.match(keycloak.KC_DB_URL, /sslmode=require/);
});

test('an outside bucket replaces SeaweedFS and uses its own credentials', () => {
  const storage = {
    S3_ENDPOINT: 'https://files.example.org',
    S3_BUCKET: 'trial-bucket',
    S3_ACCESS_KEY_ID: 'trial',
    S3_SECRET_ACCESS_KEY: secret(),
  };
  const { files, api } = settings({ ...env, ...storage });
  assert.ok(!files);
  for (const [key, value] of Object.entries(storage)) assert.equal(api[key], value);
  for (const key of ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) {
    assert.throws(() => settings({ ...env, ...storage, [key]: '' }), new RegExp(key));
  }
});

test('Caddy keeps the Compose allowlists, the web auth routes and the public HTTPS origin', () => {
  const { caddy, keycloak, api, web } = settings({ ...env, PORT: '18080' });
  const read = (dir) => readFileSync(`deploy/${dir}/Caddyfile`, 'utf8');
  const config = read('one-container').replace(/\{\$(\w+)\}/g, (_, key) => caddy[key]);
  const paths = (source, name) => source.match(new RegExp(`@${name} path (.+)`))[1].split(' ');
  assert.deepEqual(paths(config, 'api'), paths(read('compose'), 'api'));
  assert.deepEqual(
    paths(config, 'public'),
    paths(read('compose'), 'public').map((p) => '/auth' + p),
  );
  // On one host the issuer is /auth/realms/lms, and its path goes at the end of this address.
  assert.deepEqual(
    paths(config, 'assistants'),
    paths(read('compose'), 'assistants').map((p) => p.replace('/realms/', '/auth/realms/')),
  );
  assert.match(config, new RegExp(`import proxy @assistants 127\\.0\\.0\\.1:${api.PORT}\n`));
  assert.deepEqual(paths(config, 'webAuth').sort(), [
    '/auth/callback',
    '/auth/problem',
    '/auth/sign-in',
    '/auth/sign-out',
  ]);
  assert.match(config, /:18080 \{/);
  assert.match(config, /respond \/health 200/);
  // The front page answers with a redirect, so it can't say that the web app is ready.
  assert.match(
    config,
    new RegExp(
      `handle /up \\{\\s+reverse_proxy 127\\.0\\.0\\.1:${web.PORT} \\{\\s+rewrite /health\n`,
    ),
  );
  assert.match(config, /header_up X-Forwarded-Host learn\.example\.org/);
  assert.match(config, /header_up X-Forwarded-Proto https/);
  assert.match(config, /header_up X-Forwarded-Port 443/);
  assert.match(config, /respond @unclear 404[\s\S]+@public [^\n]+[\s\S]+respond @auth 404/);
  for (const port of [keycloak.KC_HTTP_PORT, api.PORT, web.PORT])
    assert.ok(config.includes('127.0.0.1:' + port));
});

test('a platform port never takes the port of a private service', () => {
  for (const port of [
    3000, 4000, 8080, 8081, 8082, 8084, 8333, 8888, 9333, 18082, 18333, 18888, 19333,
  ]) {
    const { api, web, keycloak, files } = settings({ ...env, PORT: String(port) });
    const storage = [files.S3_PORT, files.VOLUME_PORT, files.MASTER_PORT, files.FILER_PORT].map(
      Number,
    );
    assert.equal(new URL(api.S3_ENDPOINT).port, files.S3_PORT);
    const ports = [
      port,
      +api.PORT,
      +web.PORT,
      +keycloak.KC_HTTP_PORT,
      ...storage,
      ...storage.map((p) => p + 10000),
    ];
    assert.equal(new Set(ports).size, ports.length);
  }
});

test('the image gives the provider one fixed time before and after the Keycloak build', () => {
  const dockerfile = readFileSync('deploy/one-container/Dockerfile', 'utf8');
  const [build, final, ...more] = [...dockerfile.matchAll(/touch -d (@\d+) (\S+)/g)];
  assert.deepEqual(more, []);
  assert.deepEqual(final.slice(1), build.slice(1));
  assert.ok(build.index < dockerfile.indexOf('kc.sh build'));
  assert.ok(final.index > dockerfile.indexOf('COPY --from=auth'));
});

test('DigitalOcean waits for the web app, which starts last', () => {
  const template = readFileSync('.do/deploy.template.yaml', 'utf8');
  const check = template.match(/health_check:\n((?: {8}\S.*\n)+)/)[1];
  assert.match(check, /http_path: \/up\n/);
  assert.match(check, /failure_threshold: 50\n/);
});

test('one schema holds the LMS and Keycloak where the database allows no other', () => {
  const { api, keycloak } = settings({ ...env, DB_ONE_SCHEMA: 'true' });
  assert.equal(api.DB_ONE_SCHEMA, 'true');
  assert.equal(api.DB_EXTRA_SCHEMAS, '');
  assert.equal(keycloak.KC_DB_SCHEMA, 'public');
});

test('the image makes its scripts executable without COPY --chmod, which some builders ignore', () => {
  const dockerfile = readFileSync('deploy/one-container/Dockerfile', 'utf8');
  assert.doesNotMatch(dockerfile, /^COPY .*--chmod/m);
  const [, made] = dockerfile.match(/^RUN chmod 755 (.+?)(?: \\)?$/m);
  assert.deepEqual(made.split(' '), ['/app/*.sh', '/opt/keycloak/bin/*.sh']);
});

// Run the supervisor with small stand-ins. A marker takes the place of each HTTP response.
for (const end of ['web exits cleanly', 'SIGTERM', 'API exits before listening']) {
  test(`the supervisor stops all services on shutdown or failure (${end})`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'lms-processes-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const file = (name) => join(dir, name);
    for (const service of ['api', 'web']) mkdirSync(file(service));
    copyFileSync('deploy/one-container/stop-in-turn.mjs', file('stop-in-turn.mjs'));
    const supervisor = readFileSync('deploy/one-container/start.mjs', 'utf8')
      .replaceAll('/app/', dir + '/')
      .replace('/opt/keycloak/bin/', dir + '/')
      .replace("'/data'", JSON.stringify(dir));
    writeFileSync(
      file('start.mjs'),
      `
      import { existsSync } from 'node:fs';
      globalThis.fetch = async url => {
        const api = url.endsWith('/health');
        const ok = existsSync(api ? 'api.started' : 'keycloak.started');
        if (ok) (await import('node:fs')).writeFileSync(api ? 'migrated' : 'realm', '');
        return { ok };
      };
      ${supervisor}
    `,
    );
    for (const name of ['node', 'caddy', 'keycloak-start.sh', 'seaweedfs-start.sh']) {
      writeFileSync(
        file(name),
        `#!/bin/sh
        case \${0##*/} in
          node) service=\${PWD##*/} ;;
          caddy) service=caddy ;;
          keycloak*) service=keycloak ;;
          *) service=files ;;
        esac
        cd "${dir}"
        trap 'touch "$service.stopped"; exit 0' TERM
        case $service in
          api) if [ "${end}" = 'API exits before listening' ]; then exit 1; fi ;;
          keycloak) test -f migrated || exit 2 ;;
          web) test -f realm || exit 2 ;;
        esac
        touch "$service.started"
        if [ "$service" = web ]; then
          if [ "${end}" = SIGTERM ]; then kill -TERM "$PPID"; else exit 0; fi
        fi
        while :; do sleep 1; done
      `,
        { mode: 0o700 },
      );
    }
    const result = spawnSync(process.execPath, ['start.mjs'], {
      cwd: dir,
      env: { ...env, PATH: dir + ':' + process.env.PATH, TMPDIR: dir },
      stdio: 'ignore',
      timeout: 15000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, end === 'SIGTERM' ? 0 : 1);
    if (end.startsWith('API')) {
      assert.ok(!existsSync(file('keycloak.started')));
    } else {
      assert.ok(existsSync(file('web.started')));
      for (const name of ['caddy', 'api', 'keycloak', 'files'])
        assert.ok(existsSync(file(name + '.stopped')), name);
    }
  });
}

test('Compose gives the web app and Keycloak the same optional tab icon', () => {
  const compose = readFileSync('deploy/compose/docker-compose.yml', 'utf8');
  for (const service of ['web', 'keycloak']) {
    const block = compose.split('\n  ' + service + ':')[1].split(/\n  \w/)[0];
    assert.ok(block.includes('LMS_ICON: ${LMS_ICON:-}'), service);
  }
  const login = 'deploy/keycloak/themes/open-lms/login/';
  assert.ok(readFileSync(login + 'theme.properties', 'utf8').includes('lmsIcon=${env.LMS_ICON:}'));
  assert.ok(
    readFileSync(login + 'footer.ftl', 'utf8').includes('data-icon="${properties.lmsIcon}"'),
  );
});

test('the chart accepts the optional learner icon and passes it to web pods', () => {
  const chart = 'deploy/helm/open-lms/';
  const schema = JSON.parse(readFileSync(chart + 'values.schema.json', 'utf8'));
  assert.equal(schema.properties.learner.properties.icon.type, 'string');
  assert.match(readFileSync(chart + 'values.yaml', 'utf8'), /^  icon: ''/m);
  assert.ok(
    readFileSync(chart + 'templates/_helpers.tpl', 'utf8').includes(
      'LMS_ICON: {{ .root.Values.learner.icon | quote }}',
    ),
  );
});
