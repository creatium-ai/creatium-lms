package openlms.signin;

import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.authenticators.util.AuthenticatorUtils;
import org.keycloak.models.RealmModel;
import org.keycloak.models.RoleModel;
import org.keycloak.models.UserModel;
import org.keycloak.models.credential.OTPCredentialModel;
import org.keycloak.models.credential.PasswordCredentialModel;

/** Reads the facts that {@link AccountRules} decides by. Read again at every step of a sign-in. */
final class CodeAccount {
  /** Given by the LMS, last of all, to an account it made without a password (docs/deploy.md). */
  static final String MARK = "lms-signs-in-by-code";
  /** Given by the LMS to an account it made for an invite, until the person first comes in. */
  static final String INVITED = "lms-invited";
  private static final String ADMIN_ROLE = "lms-admin";
  /** apply-authenticator-step.sh sets it to "off" only once the whole step is out of the realm. */
  private static final String AUTHENTICATOR_STEP = "lms.authenticator-step";

  private CodeAccount() {}

  static boolean mayUsePass(AuthenticationFlowContext context, UserModel person) {
    return person != null && rules(context, person).mayUsePass();
  }

  static boolean mayUseCode(AuthenticationFlowContext context, UserModel person) {
    return person != null && rules(context, person).mayUseCode();
  }

  /**
   * Tells the web app that an account without a password could sign in here. Only while this page
   * offers a code. The answer is the same for everyone and says nothing about an account.
   */
  static void advertise(AuthenticationFlowContext context) {
    if ("lms-web".equals(context.getAuthenticationSession().getClient().getClientId())
        && context.getRealm().getRole(MARK) != null) {
      context.getSession().getContext().getHttpResponse().setHeader("X-LMS-Code-Sign-In", "1");
    }
  }

  /**
   * An invited person came in with an emailed code. From now on the account is theirs, so the LMS
   * must find the lasting mark on it: an invite link could else still choose its password.
   */
  static void cameIn(AuthenticationFlowContext context, UserModel person) {
    RoleModel invited = context.getRealm().getRole(INVITED);
    RoleModel mark = context.getRealm().getRole(MARK);
    if (mark != null && holds(person, invited)) {
      person.grantRole(mark);
      person.deleteRoleMapping(invited);
    }
  }

  private static boolean holds(UserModel person, RoleModel role) {
    return role != null && person.hasDirectRole(role);
  }

  private static AccountRules rules(AuthenticationFlowContext context, UserModel person) {
    RealmModel realm = context.getRealm();
    RoleModel admin = realm.getRole(ADMIN_ROLE);
    RoleModel mark = realm.getRole(MARK);
    var credentials = person.credentialManager();
    return new AccountRules(
        usable(context, person),
        credentials.isConfiguredFor(PasswordCredentialModel.TYPE),
        holds(person, mark) || (mark != null && holds(person, realm.getRole(INVITED))),
        linked(context, person),
        admin != null && person.hasRole(admin),
        credentials.isConfiguredFor(OTPCredentialModel.TYPE),
        !"off".equals(realm.getAttribute(AUTHENTICATOR_STEP)),
        person.isEmailVerified());
  }

  private static boolean usable(AuthenticationFlowContext context, UserModel person) {
    return person.isEnabled()
        && person.getFederationLink() == null
        && person.getFirstAttribute("LDAP_ID") == null
        && AuthenticatorUtils.getDisabledByBruteForceEventError(context, person) == null;
  }

  /** A broker link is separate from a directory's federationLink, even with a local password. */
  private static boolean linked(AuthenticationFlowContext context, UserModel person) {
    try (var links = context.getSession().users().getFederatedIdentitiesStream(context.getRealm(), person)) {
      return links.findAny().isPresent();
    }
  }
}
