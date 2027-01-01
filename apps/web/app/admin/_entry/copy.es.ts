import type { Texts } from '../../_language/texts';
import type { ENTRY_COPY, GOOGLE_COPY } from './copy';

export const ENTRY_ES: Texts<typeof ENTRY_COPY> = {
  title: 'Te damos la bienvenida',
  lead: 'Cursos, personas y resultados en un solo lugar',
  learnerLead: 'Tus cursos y tu práctica en un solo lugar',
  signIn: 'Iniciar sesión',
  next: 'Continuar',
  email: 'Correo del trabajo',
  codeEmail: 'Escribe tu correo y te enviaremos un código.',
  sendCode: 'Enviar código',
  usePassword: 'Usar tu contraseña',
  placeholder: 'nombre@empresa.com',
  emailWrong: 'Esto no es una dirección de correo. Revísala y vuelve a intentarlo.',
  or: 'o',
  google: 'Google',
  sso: 'SSO',
  noAccount: '¿No tienes una cuenta?',
  signUp: 'Crear cuenta',
  phoneNoAccount: '¿Es la primera vez que lo configuras?',
  phoneSignUp: 'Empezar la configuración',
  learnerNoAccount: '¿Aún no tienes cuenta? Pídesela a tu administrador.',
  signUpTitle: 'Configura tu LMS',
  signUpBody:
    'Quien instaló este LMS tiene la primera cuenta de administrador. Inicia sesión con ella para poner nombre a tu organización y elegir cómo entran las personas.',
  startSetup: 'Empezar la configuración',
  invited: '¿Te unes a un equipo que ya está aquí? Pide una invitación a tu administrador.',
  haveAccount: '¿Ya tienes una cuenta?',
};

export const GOOGLE_ES: Texts<typeof GOOGLE_COPY> = {
  button: 'Continuar con Google',
  back: 'Volver',
  problems: {
    no_account: {
      title: 'Aún no hay ninguna cuenta',
      lead: 'Nadie tiene aquí ese correo de Google. Pide una invitación a tu administrador.',
    },
    refused: {
      title: 'Google no funciona aquí',
      lead: 'Inicia sesión de otra forma o pregunta a tu administrador.',
    },
    use_email: {
      title: 'Usa tu correo',
      lead: 'Tenemos que enviar un código a esta dirección.',
    },
    other_email: {
      title: 'Esta invitación es para otro correo',
      lead: 'Elige la cuenta de Google que recibió la invitación.',
    },
    unavailable: {
      title: 'El inicio de sesión con Google no está disponible',
      lead: 'Vuelve a intentarlo en un momento o usa tu correo.',
    },
    wait: {
      title: 'Demasiados intentos',
      lead: 'Espera unos minutos y vuelve a intentarlo.',
    },
    failed: { title: 'No funcionó', lead: 'Vuelve a intentarlo.' },
  },
};
