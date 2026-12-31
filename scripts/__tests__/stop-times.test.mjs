import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// A checkout on Windows may end its lines with CRLF.
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
/** The lines of one service of a Compose file. */
const service = (compose, name) =>
  compose.match(new RegExp(`^ {2}${name}:\\n(?: {3,}.*\\n)+`, 'm'))[0];

for (const file of ['deploy/compose/docker-compose.yml', 'deploy/one-click/docker-compose.yml']) {
  test(`${file} lets the API and the web app end what they have begun`, () => {
    for (const name of ['api', 'web']) {
      assert.match(service(read(file), name), /^ {4}stop_grace_period: 60s$/m, name);
    }
  });
}

test('Helm gives as long, after the time in which the Service lets go of the pod', () => {
  const template = read('deploy/helm/open-lms/templates/deployment.yaml');
  const [, before] = template.match(/preStop:\s+exec:\s+command: \['sleep', '(\d+)'\]/);
  const [, all] = read('deploy/helm/open-lms/values.yaml').match(
    /^terminationGracePeriodSeconds: (\d+)$/m,
  );
  assert.match(
    template,
    /^ {6}terminationGracePeriodSeconds: \{\{ \$\.Values\.terminationGracePeriodSeconds \}\}$/m,
  );
  assert.equal(Number(all) - Number(before), 60);
});

test('the servers in the images get the signal themselves', () => {
  // The shell form is there for its variable. `exec` puts Node in the place of the shell.
  assert.match(read('deploy/docker/next.Dockerfile'), /^CMD exec node /m);
  assert.match(read('deploy/docker/api.Dockerfile'), /^CMD \["node", /m);
});
