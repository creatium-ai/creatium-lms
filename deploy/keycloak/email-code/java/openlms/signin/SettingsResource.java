package openlms.signin;

import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.ForbiddenException;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.PATCH;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.Provider;
import java.util.Map;
import org.keycloak.Config;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.utils.KeycloakModelUtils;
import org.keycloak.services.managers.AppAuthManager;
import org.keycloak.services.resource.RealmResourceProvider;

/** A dedicated confidential service account can manage one explicitly bound realm. */
@Provider
@Produces(MediaType.APPLICATION_JSON)
public final class SettingsResource implements RealmResourceProvider {
  private final KeycloakSession session;
  private final RealmModel realm;

  SettingsResource(KeycloakSession session) {
    this.session = session;
    realm = session.getContext().getRealm();
  }

  @Override public Object getResource() { return this; }
  @Override public void close() {}

  private void authorize() {
    String id = System.getenv("LMS_SIGN_IN_CLIENT_ID");
    if (id == null || id.isBlank() || Config.getAdminRealm().equals(realm.getName())
        || !realm.getName().equals(System.getenv("LMS_SIGN_IN_REALM"))) throw new ForbiddenException();
    var auth = new AppAuthManager.BearerTokenAuthenticator(session).authenticate();
    if (auth == null || auth.client() == null || auth.user() == null
        || !id.equals(auth.client().getClientId()) || auth.client().isPublicClient()
        || !auth.client().isServiceAccountsEnabled()
        || !auth.client().getId().equals(auth.user().getServiceAccountClientLink())) {
      throw new ForbiddenException();
    }
  }

  @GET public Response read() {
    authorize();
    return snapshot(new RealmSettings(session, realm));
  }

  private Response snapshot(RealmSettings settings) {
    return Response.ok(settings.snapshot()).header("Cache-Control", "no-store").build();
  }

  private static Response refused(int status) {
    return Response.status(status).type(MediaType.APPLICATION_JSON)
        .entity(Map.of("error", status == 409 ? "conflict" : "invalid_settings"))
        .header("Cache-Control", "no-store").build();
  }

  @PATCH @Consumes(MediaType.APPLICATION_JSON)
  public Response write(Map<String, Object> body) {
    authorize();
    var change = Settings.parse(body);
    if (change == null) return refused(400);
    String key = "lms-login-policy:" + realm.getId();
    // Coordinate writers across nodes until the realm transaction finishes.
    var locks = session.singleUseObjects();
    if (!locks.putIfAbsent(key, 60)) return refused(409);
    try {
      // Authorization already loaded a realm snapshot. Read again inside the lock so
      // a competing request cannot apply the version it saw before the last commit.
      String realmId = realm.getId();
      return KeycloakModelUtils.runJobInTransactionWithResult(session.getKeycloakSessionFactory(), tx -> {
        var current = tx.realms().getRealm(realmId);
        if (current == null) return refused(409);
        tx.getContext().setRealm(current);
        var settings = new RealmSettings(tx, current);
        return settings.apply(change) ? snapshot(settings) : refused(409);
      });
    } finally {
      locks.remove(key);
    }
  }
}
