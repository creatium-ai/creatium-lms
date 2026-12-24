package openlms.signin;

import java.util.Map;
import org.keycloak.models.IdentityProviderModel;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;

/** Only explicitly selected brokers are managed. Never return provider credentials. */
final class RealmSettings {
  private static final String PREFIX = "lms.signIn.";
  private final KeycloakSession session;
  private final RealmModel realm;
  private final IdentityProviderModel google;
  private final IdentityProviderModel sso;
  private final Settings.Available available;
  private final boolean required;

  RealmSettings(KeycloakSession session, RealmModel realm) {
    this.session = session;
    this.realm = realm;
    google = broker(System.getenv("LMS_SIGN_IN_GOOGLE_ALIAS"), true);
    sso = broker(System.getenv("LMS_SIGN_IN_SSO_ALIAS"), false);
    boolean mail = Boolean.parseBoolean(System.getenv("LMS_EMAIL_CODE")) && CodeMail.canSend(realm)
        && present(realm.getSmtpConfig(), "from");
    available = new Settings.Available(mail, google != null, sso != null);
    String floor = System.getenv("REQUIRE_ADMIN_MFA");
    required = floor != null && !floor.isBlank() && !"false".equals(floor);
  }

  private static boolean present(Map<String, String> config, String key) {
    return config.get(key) != null && !config.get(key).isBlank();
  }

  private IdentityProviderModel broker(String alias, boolean isGoogle) {
    if (alias == null || alias.isBlank()) return null;
    var model = session.identityProviders().getByAlias(alias);
    if (model == null || Boolean.TRUE.equals(model.isLinkOnly())
        || Boolean.TRUE.equals(model.isHideOnLogin())) return null;
    var config = model.getConfig();
    boolean configured = switch (model.getProviderId()) {
      case "google" -> isGoogle && present(config, "clientId") && present(config, "clientSecret");
      case "oidc" -> !isGoogle && present(config, "clientId")
          && present(config, "authorizationUrl") && present(config, "tokenUrl");
      case "saml" -> !isGoogle && present(config, "singleSignOnServiceUrl");
      default -> false;
    };
    return configured ? model : null;
  }

  private int version() {
    return realm.getAttribute(PREFIX + "version", 0);
  }

  Map<String, Object> snapshot() {
    return Map.of(
        "version", version(), "available", available, "mfaRequired", required,
        "password", realm.getAttribute(PREFIX + "password", true),
        "emailCode", available.emailCode() && realm.getAttribute(PREFIX + "emailCode", true),
        "adminMfa", required || realm.getAttribute(PREFIX + "adminMfa",
            !"false".equals(System.getenv("REQUIRE_ADMIN_MFA"))),
        "google", google != null && google.isEnabled(), "sso", sso != null && sso.isEnabled());
  }

  boolean apply(Settings change) {
    if (change.requiresInviteCodes() && !LocalInvite.configured(realm)) return false;
    if (!change.allowed(available, required, version())) return false;
    boolean password = realm.getAttribute(PREFIX + "password", true);
    if (password && !change.password()) {
      realm.setAttribute(PREFIX + "reset", realm.isResetPasswordAllowed());
      realm.setResetPasswordAllowed(false);
    } else if (!password && change.password()) {
      realm.setResetPasswordAllowed(realm.getAttribute(PREFIX + "reset", false));
      realm.removeAttribute(PREFIX + "reset");
    }
    realm.setAttribute(PREFIX + "password", change.password());
    realm.setAttribute(PREFIX + "emailCode", change.emailCode());
    realm.setAttribute(PREFIX + "adminMfa", change.adminMfa());
    realm.setAttribute(PREFIX + "version", Math.incrementExact(change.version()));
    setEnabled(google, change.google());
    setEnabled(sso, change.sso());
    return true;
  }

  private void setEnabled(IdentityProviderModel model, boolean enabled) {
    if (model == null || model.isEnabled() == enabled) return;
    model.setEnabled(enabled);
    session.identityProviders().update(model);
  }
}
