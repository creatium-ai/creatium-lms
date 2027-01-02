import type { AdminStateKind } from '../_guard/decide';
import type { COMPANY_STATES, StateCopy } from './state-copy';

/** The picture and the next steps of a message are the same in every language. */
export type StateText = Pick<StateCopy, 'title' | 'body'>;

export const COMPANY_STATES_ES: Readonly<Record<keyof typeof COMPANY_STATES, StateText>> = {
  company_closed: {
    title: 'Este LMS está cerrado.',
    body: 'Pregunta a la persona que lo gestiona.',
  },
  company_changed: {
    title: 'Abriste otro LMS',
    body: 'Esta página es del que tenías abierto antes. No se ha cambiado nada.',
  },
  company_people_limit: {
    title: 'Este LMS ha llegado a su límite de personas',
    body: 'Pregunta a la persona que gestiona este LMS.',
  },
};

const NEEDS_CODE = 'Tu rol necesita un código de un solo uso';

export const STATES_ES: Readonly<Record<AdminStateKind, StateText>> = {
  signed_out: {
    title: 'Has cerrado la sesión',
    body: 'Inicia sesión para abrir el área de administración.',
  },
  not_registered: {
    title: 'Aún no estás en la lista',
    body: 'Iniciaste sesión, pero nadie te ha añadido a esta organización. Pide a un administrador que te añada y vuelve a iniciar sesión.',
  },
  email_not_verified: {
    title: 'Primero confirma tu correo',
    body: 'El inicio de sesión funcionó, pero tu correo aún no está confirmado. Confírmalo con el mensaje que te envió la página de inicio de sesión y vuelve a intentarlo.',
  },
  ...COMPANY_STATES_ES,
  deactivated: {
    title: 'Tu cuenta está desactivada',
    body: 'Un administrador ha desactivado tu cuenta, así que no puedes usar el área de administración. Si es un error, pídele que la vuelva a activar.',
  },
  no_admin_access: {
    title: 'No tienes acceso de administrador',
    body: 'Con tu cuenta puedes aprender aquí, y un administrador puede darle un rol.',
  },
  admin_needs_code: {
    title: NEEDS_CODE,
    body: '¿Acabas de configurar un código de un solo uso? Cierra la sesión e iníciala otra vez con un código nuevo. Si no, los códigos de un solo uso aún no están activados para tu rol. Pide que los active a quien gestiona aquí el inicio de sesión.',
  },
  school_admin_needs_code: {
    title: NEEDS_CODE,
    body: 'Iniciaste sesión a través de tu escuela o empresa, así que alguien tiene que comprobar antes tu código de un solo uso. Habla con quien gestiona aquí el inicio de sesión. Mirará contigo tu dispositivo y activará el código para tu rol. Si ya lo ha hecho, cierra la sesión e iníciala otra vez con un código nuevo.',
  },
  auth_unavailable: {
    title: 'El servidor de inicio de sesión no responde',
    body: 'Ahora mismo no pudimos comprobar quién eres. No se ha perdido nada. Espera un minuto y vuelve a intentarlo.',
  },
  unreachable: {
    title: 'No pudimos conectar con el servidor',
    body: 'El área de administración no se pudo cargar. Comprueba tu conexión y vuelve a intentarlo.',
  },
  error: {
    title: 'Algo salió mal',
    body: 'Vuelve a intentarlo. Si sigue ocurriendo, di al equipo de soporte qué estabas haciendo y cuándo.',
  },
  not_configured: {
    title: 'El área de administración aún no está configurada',
    body: 'A este servidor le falta un ajuste que necesita para conectar con el resto del sistema. Da esta referencia a quien lo gestiona: el registro del servidor dice qué ajuste es.',
  },
};
