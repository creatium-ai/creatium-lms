package openlms.signin;

import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.protocol.oidc.endpoints.AuthorizationEndpoint;
import org.keycloak.sessions.AuthenticationSessionModel;

/**
 * Whether this sign-in goes to the password page instead of a code: asked for on the web app's own
 * sign-in page, or on the page here. It says nothing about the account, so it may stand in an address.
 */
final class ByPassword {
  static final String NOTE =
      AuthorizationEndpoint.LOGIN_SESSION_NOTE_ADDITIONAL_REQ_PARAMS_PREFIX + "lms_use_password";
  static final String CHOSEN = "lms.email-code.by-password";

  private ByPassword() {}

  static boolean chosen(AuthenticationSessionModel attempt) {
    return attempt.getAuthNote(CHOSEN) != null || "1".equals(attempt.getClientNote(NOTE));
  }

  static void choose(AuthenticationSessionModel attempt) {
    attempt.setAuthNote(CHOSEN, "true");
  }

  /** "Start again" keeps what the web app sent, so only a wish for a code takes that away. */
  static void undo(AuthenticationSessionModel attempt) {
    attempt.removeAuthNote(CHOSEN);
    attempt.removeClientNote(NOTE);
  }

  /** The web app shows its button only for a server that would not mail a code all the same. */
  static void advertise(AuthenticationFlowContext context) {
    if ("lms-web".equals(context.getAuthenticationSession().getClient().getClientId())) {
      context.getSession().getContext().getHttpResponse().setHeader("X-LMS-Use-Password", "1");
    }
  }
}
