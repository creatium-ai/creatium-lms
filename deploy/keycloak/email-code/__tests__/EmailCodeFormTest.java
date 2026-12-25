package openlms.signin;

import jakarta.ws.rs.core.MultivaluedHashMap;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.AuthenticationProcessor;
import org.keycloak.forms.login.LoginFormsProvider;
import org.keycloak.http.HttpRequest;
import org.keycloak.models.ClientModel;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.SingleUseObjectProvider;
import org.keycloak.models.UserProvider;
import org.keycloak.models.utils.FormMessage;
import org.keycloak.services.messages.Messages;
import org.keycloak.sessions.AuthenticationSessionModel;

/** Exercise the form with the notes Keycloak carries into a fork and a one-use success message. */
public final class EmailCodeFormTest {
  public static void main(String[] args) {
    var notes = new HashMap<String, String>();
    notes.put(AuthenticationProcessor.FORKED_FROM, "reset-tab");
    var client = stub(ClientModel.class, (p, m, a) -> "test");
    var attempt = stub(AuthenticationSessionModel.class, (p, m, a) -> switch (m.getName()) {
      case "getClient" -> client;
      case "getClientNote" -> "login_hint".equals(a[0]) ? "first@example.test" : null;
      case "getAuthNote" -> notes.get(a[0]);
      case "setAuthNote" -> notes.put((String) a[0], (String) a[1]);
      case "removeAuthNote" -> notes.remove(a[0]);
      default -> null;
    });
    var realm = stub(RealmModel.class, (p, m, a) -> switch (m.getName()) {
      case "getName" -> "lms";
      case "getSmtpConfig" -> Map.of("host", "mail");
      case "isLoginWithEmailAllowed" -> true;
      default -> null;
    });
    var session = stub(KeycloakSession.class, (p, m, a) -> switch (m.getName()) {
      case "users" -> stub(UserProvider.class, (u, method, args2) -> null);
      case "getProvider" -> stub(SingleUseObjectProvider.class, (s, method, args2) -> true);
      default -> null;
    });
    var fields = new MultivaluedHashMap<String, String>();
    fields.putSingle("username", "reset@example.test");
    var request = stub(HttpRequest.class, (p, m, a) -> switch (m.getName()) {
      case "getHttpMethod" -> fields.isEmpty() ? "GET" : "POST";
      case "getDecodedFormParameters" -> fields;
      default -> null;
    });
    var pages = new ArrayList<String>();
    var addresses = new ArrayList<String>();
    var form = stub(LoginFormsProvider.class, (p, m, a) -> {
      if (m.getName().equals("setAttribute") && "resetAddress".equals(a[0])) {
        addresses.add((String) a[1]);
      }
      if (m.getName().equals("createForm")) {
        pages.add((String) a[0]);
        return null;
      }
      return p;
    });
    var context = stub(AuthenticationFlowContext.class, (p, m, a) -> switch (m.getName()) {
      case "getAuthenticationSession" -> attempt;
      case "getRealm" -> realm;
      case "getSession" -> session;
      case "getHttpRequest" -> request;
      case "getForwardedSuccessMessage" -> pages.isEmpty() ? new FormMessage(Messages.EMAIL_SENT) : null;
      case "form" -> form;
      default -> null;
    });
    var signIn = new EmailCodeForm(session, true);
    signIn.authenticate(context);
    assert SentCode.in(attempt) == null : "the reset sent a sign-in code";
    fields.clear();
    signIn.authenticate(context);
    assert SentCode.in(attempt) == null : "reloading sent a sign-in code";
    assert pages.equals(List.of("sign-in-email.ftl", "sign-in-email.ftl"));
    assert addresses.equals(List.of("reset@example.test", "reset@example.test"));

    fields.putSingle("email", "not an address");
    signIn.action(context);
    fields.clear();
    signIn.authenticate(context);
    assert SentCode.in(attempt) == null : "reloading after a mistyped address sent a sign-in code";
    assert pages.getLast().equals("sign-in-email.ftl");

    fields.putSingle("email", "chosen@example.test");
    signIn.action(context);
    assert SentCode.in(attempt).address().equals("chosen@example.test");
    fields.clear();
    signIn.authenticate(context);
    assert pages.getLast().equals("sign-in-code.ftl") : "the reset page came back after asking for a code";

    SentCode.forget(attempt);
    signIn.authenticate(context);
    assert SentCode.in(attempt).address().equals("first@example.test") : "a fork alone hid the hint";
  }

  private static <T> T stub(Class<T> type, InvocationHandler handler) {
    return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, handler));
  }
}
