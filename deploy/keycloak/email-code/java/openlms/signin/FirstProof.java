package openlms.signin;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserCredentialModel;
import org.keycloak.models.UserModel;
import org.keycloak.models.credential.PasswordCredentialModel;

/**
 * The first time a code proves the address of an account. Until now nobody knew whose account it
 * was, so every way in from before ends: only the person who reads the mailbox keeps it.
 */
final class FirstProof {
  private static final int RANDOM_BYTES = 24;

  private FirstProof() {}

  static void take(KeycloakSession session, RealmModel realm, UserModel person) {
    var credentials = person.credentialManager();
    boolean hadPassword = credentials.isConfiguredFor(PasswordCredentialModel.TYPE);
    credentials.getStoredCredentialsStream().toList()
        .forEach(old -> credentials.removeStoredCredentialById(old.getId()));
    if (hadPassword) {
      // One that nobody knows, so a code and "Forgot password?" go on working for this account.
      credentials.updateCredential(UserCredentialModel.password(unknownPassword()));
    }
    session.users().getFederatedIdentitiesStream(realm, person).toList()
        .forEach(link -> session.users()
            .removeFederatedIdentity(realm, person, link.getIdentityProvider()));
    var sessions = session.sessions();
    sessions.removeUserSessions(realm, person);
    sessions.getOfflineUserSessionsStream(realm, person).toList()
        .forEach(old -> sessions.removeOfflineUserSession(realm, old));
    session.users().setNotBeforeForUser(realm, person, (int) Instant.now().getEpochSecond());
    // The code came from this address, which is all that Keycloak's own check asks.
    person.setEmailVerified(true);
  }

  /** The ending meets a realm's rules on capitals, digits and signs. */
  private static String unknownPassword() {
    byte[] random = new byte[RANDOM_BYTES];
    new SecureRandom().nextBytes(random);
    return Base64.getUrlEncoder().encodeToString(random) + "aA1!";
  }
}
