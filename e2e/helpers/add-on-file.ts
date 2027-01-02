import type { Page } from '@playwright/test';

/** A check mark on a tile. */
const ICON =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAACVBMVEUAAAAPXFz69/BQHrqlAAAAAXRSTlMAQObYZgAAAMVJREFUeNrtl8ESg0AIQzf8/0fbm7Vs2GA6dqaznHnvoIBmjEtBqEEKrTLxrAA8A+AZAM8AeAbANLgCwDRsgcm/DFvQFESEJYjIhtHlPw2jzd8WhCkgvCxg/GMCyosCzmuCgp8Icl/FZ0HuLPkkyL01zwRhC0LkyTM4gRU/fwsnsuRnc/AGrfnpIEWq7k1s8GSUbQFkni6TyvNtFPlinTW+ugcSXx4Uhf+Lz/v+T/yG4Pd5wY88fujyY58fPP3o64fv2/H/ADZsEFdmNmurAAAAAElFTkSuQmCC';

const TOOL_PART = 'https://purl.imsglobal.org/spec/lti-tool-configuration';

/** The file of a made-up add-on that runs at this host. */
export const addonAt = (host: string): string => JSON.stringify(fileAt(host));

/** The next one: it starts elsewhere, and wants the role of learners and who enrolls too. */
export function nextAddonAt(host: string): string {
  const file = fileAt(host);
  const part = file[TOOL_PART];
  const roles = 'https://purl.imsglobal.org/spec/lti/claim/roles';
  const webhook = { url: `https://${host}/hook`, events: ['person.enrolled', 'course.completed'] };
  return JSON.stringify({
    ...file,
    [TOOL_PART]: {
      ...part,
      target_link_uri: `https://${host}/start`,
      claims: [...part.claims, roles],
    },
    open_lms_addon: { ...file.open_lms_addon, webhook },
  });
}

function fileAt(host: string) {
  return {
    client_name: 'Quiz by Example',
    initiate_login_uri: `https://${host}/login`,
    redirect_uris: [`https://${host}/launch`],
    jwks_uri: `https://${host}/keys`,
    scope: 'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly',
    [TOOL_PART]: {
      domain: host,
      description: 'Short quizzes after a lesson.',
      target_link_uri: `https://${host}/launch`,
      custom_parameters: { level: 'two' },
      claims: ['sub', 'name', 'email'],
    },
    open_lms_addon: {
      maker: 'Example Learning',
      icon: ICON,
      webhook: { url: `https://${host}/hook`, events: ['course.completed'] },
    },
  };
}

export const chooseAddonFile = (page: Page, text: string): Promise<void> =>
  page
    .getByRole('dialog')
    .locator('input[type="file"]')
    .setInputFiles({
      name: 'quiz.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
