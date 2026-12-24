package openlms.signin;

import org.keycloak.authentication.Authenticator;
import org.keycloak.authentication.authenticators.browser.UsernamePasswordFormFactory;
import org.keycloak.models.KeycloakSession;

/**
 * Takes the place of Keycloak's own password step, under the same name. The sign-in flow of a realm
 * stays as it is, and so do the steps after it, such as an admin's one-time code. Sign-up
 * passes work independently of the optional emailed code.
 */
public final class EmailCodeFormFactory extends UsernamePasswordFormFactory {
  private final boolean byEmail =
      "true".equalsIgnoreCase(System.getenv().getOrDefault("LMS_EMAIL_CODE", "").trim());

  @Override
  public Authenticator create(KeycloakSession session) {
    return new EmailCodeForm(session, byEmail);
  }

  /** Above Keycloak's own, which has 0. */
  @Override
  public int order() {
    return 10;
  }
}
