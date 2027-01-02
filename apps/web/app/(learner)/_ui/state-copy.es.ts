import { COMPANY_STATES_ES, type StateText } from '../../admin/_ui/state-copy.es';
import type { MessageKind } from './state-copy';

const NOT_AVAILABLE = 'Este curso no está disponible ahora';
const SIGNED_OUT = 'Has cerrado la sesión';
const NO_PAGE = 'Esta página no existe';
const OLD_LINK =
  'El enlace puede ser antiguo o estar mal escrito. En Mis cursos están todos los cursos que puedes abrir.';
const WENT_WRONG = 'Algo salió mal';
const NO_ANSWER = 'El servidor de inicio de sesión no responde';

export const LEARNER_ES: Readonly<Record<MessageKind, StateText>> = {
  signed_out: { title: SIGNED_OUT, body: 'Inicia sesión para abrir tus cursos.' },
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
    body: 'Un administrador ha desactivado tu cuenta, así que no puedes abrir tus cursos. Si es un error, pídele que la vuelva a activar.',
  },
  auth_unavailable: {
    title: NO_ANSWER,
    body: 'Ahora mismo no pudimos comprobar quién eres. No se ha perdido nada. Espera un minuto y vuelve a intentarlo.',
  },
  unreachable: {
    title: 'No pudimos conectar con el servidor',
    body: 'Tus cursos no se pudieron cargar. Comprueba tu conexión y vuelve a intentarlo.',
  },
  error: {
    title: WENT_WRONG,
    body: 'Vuelve a intentarlo. Si sigue ocurriendo, di al equipo de soporte qué estabas haciendo y cuándo.',
  },
  not_configured: {
    title: 'Tus cursos aún no están configurados',
    body: 'A este servidor le falta un ajuste que necesita para conectar con el resto del sistema. Da esta referencia a quien lo gestiona: el registro del servidor dice qué ajuste es.',
  },
  page_not_found: { title: NO_PAGE, body: OLD_LINK },
  address_not_found: {
    title: NO_PAGE,
    body: 'Ningún LMS tiene esta dirección. Comprueba que esté bien escrita o pregunta a quien te la dio.',
  },
  course_not_found: { title: 'Este curso no existe', body: OLD_LINK },
  item_not_found: {
    title: 'Esta lección no está en el curso',
    body: 'Puede que la hayan quitado o que el enlace sea antiguo. Todo lo que hiciste en ella está guardado.',
  },
  not_enrolled: {
    title: 'No tienes este curso',
    body: 'Si deberías tenerlo, pregunta a la persona que gestiona tus cursos.',
  },
  course_unavailable: {
    title: NOT_AVAILABLE,
    body: 'Lo han retirado. Todo lo que hiciste en él está guardado.',
  },
  access_ended: {
    title: 'Este curso se ha cerrado para ti',
    body: 'Tu acceso terminó. Lo que hiciste antes está guardado.',
  },
  unenrolled_midway: {
    title: 'Ya no tienes este curso',
    body: 'Te lo quitaron mientras estabas aquí. Tu progreso hasta ahora está guardado.',
  },
  unpublished_midway: {
    title: NOT_AVAILABLE,
    body: 'Lo retiraron mientras estabas aquí. Tu progreso hasta ahora está guardado.',
  },
  signed_out_midway: {
    title: SIGNED_OUT,
    body: 'Tu sesión terminó mientras estabas aquí. Se conserva tu progreso hasta la última vez que se guardó. Inicia sesión otra vez para continuar.',
  },
  error_midway: {
    title: WENT_WRONG,
    body: 'Se conserva tu progreso hasta la última vez que se guardó. Vuelve a intentarlo. Si sigue ocurriendo, di al equipo de soporte qué estabas haciendo y cuándo.',
  },
  sign_in_failed: {
    title: 'El inicio de sesión no terminó',
    body: 'Puede que tardara demasiado o que se abriera en otra pestaña. Inicia sesión otra vez. Si sigue ocurriendo, díselo a tu administrador.',
  },
  other_lms_failed: {
    title: 'El curso no se abrió',
    body: 'Vuelve a tu otro LMS y abre el curso otra vez, en una ventana nueva. Si sigue ocurriendo, díselo a tu administrador allí.',
  },
  sign_in_unavailable: {
    title: NO_ANSWER,
    body: 'Espera un minuto y vuelve a iniciar sesión.',
  },
  sign_in_not_configured: {
    title: 'El inicio de sesión aún no está configurado',
    body: 'A este servidor le falta un ajuste que necesita para el inicio de sesión. Díselo a quien lo gestiona: el registro del servidor dice qué ajuste es.',
  },
};
