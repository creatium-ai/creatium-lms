package openlms.signin;

import java.util.stream.Stream;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.models.FederatedIdentityModel;
import org.keycloak.models.RealmModel;
import org.keycloak.models.RoleModel;
import org.keycloak.models.UserModel;

/** A directly assigned invitation role is evidence of local provisioning. Never infer it from email. */
final class LocalInvite {
  private static final boolean ENABLED = Boolean.parseBoolean(System.getenv("LMS_INVITE_EMAIL_CODE"));

  private LocalInvite() {}

  static boolean configured(RealmModel realm) {
    return ENABLED && realm.getRole("lms-email-invite") != null;
  }

  static boolean eligible(AuthenticationFlowContext context, UserModel person) {
    if (!ENABLED || !person.isEmailVerified() || !person.getEmail().equalsIgnoreCase(person.getUsername())) {
      return false;
    }
    RoleModel marker = context.getRealm().getRole("lms-email-invite");
    if (marker == null || !person.hasDirectRole(marker)) {
      return false;
    }
    try (Stream<FederatedIdentityModel> links =
        context.getSession().users().getFederatedIdentitiesStream(context.getRealm(), person)) {
      return links.findAny().isEmpty();
    }
  }
}
