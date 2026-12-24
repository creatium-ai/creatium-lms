package openlms.signin;

import org.keycloak.cookie.CookieProvider;
import org.keycloak.cookie.CookieType;
import org.keycloak.cookie.DefaultCookieProvider;
import org.keycloak.cookie.DefaultCookieProviderFactory;
import org.keycloak.models.KeycloakSession;
import org.keycloak.protocol.RestartLoginCookie;
import org.keycloak.sessions.AuthenticationSessionModel;

/**
 * Keycloak 26 copies all client notes into KC_RESTART before it runs the password step.
 * Keep the pass only in the live authentication session. Restarting must never replay it.
 */
public final class SignInCookieFactory extends DefaultCookieProviderFactory {
  @Override
  public int order() {
    return 10;
  }

  @Override
  public CookieProvider create(KeycloakSession session) {
    return new SignInCookies(session);
  }

  static RestartLoginCookie restartWithoutPass(AuthenticationSessionModel attempt) {
    var cookie = new RestartLoginCookie(attempt);
    cookie.getNotes().remove(SignInPass.NOTE);
    return cookie;
  }

  static final class SignInCookies extends DefaultCookieProvider {
    private final KeycloakSession session;

    SignInCookies(KeycloakSession session) {
      super(session);
      this.session = session;
    }

    @Override
    public void set(CookieType type, String value) {
      if (type == CookieType.AUTH_RESTART) {
        var attempt = session.getContext().getAuthenticationSession();
        if (attempt != null && attempt.getClientNote(SignInPass.NOTE) != null) {
          value = RestartLoginCookie.encodeAndEncrypt(session, restartWithoutPass(attempt));
        }
      }
      super.set(type, value);
    }
  }
}
