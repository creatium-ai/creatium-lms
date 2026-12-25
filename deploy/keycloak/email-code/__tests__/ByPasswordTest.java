package openlms.signin;

import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import org.keycloak.sessions.AuthenticationSessionModel;

/** Who gets the password page first. Run against the compiled add-on at image build time. */
public final class ByPasswordTest {
  public static void main(String[] args) {
    assert !ByPassword.chosen(attempt(Map.of()));
    assert !ByPassword.chosen(attempt(Map.of(ByPassword.NOTE, "0")));
    assert ByPassword.NOTE.endsWith("lms_use_password");

    var asked = attempt(Map.of(ByPassword.NOTE, "1"));
    assert ByPassword.chosen(asked);
    ByPassword.undo(asked);
    assert !ByPassword.chosen(asked);

    var here = attempt(Map.of());
    ByPassword.choose(here);
    assert ByPassword.chosen(here);
    ByPassword.undo(here);
    assert !ByPassword.chosen(here);
  }

  /** Only the notes of a sign-in: those the client sent, and those of the steps. */
  private static AuthenticationSessionModel attempt(Map<String, String> sent) {
    var client = new HashMap<>(sent);
    var steps = new HashMap<String, String>();
    return (AuthenticationSessionModel) Proxy.newProxyInstance(
        ByPasswordTest.class.getClassLoader(),
        new Class<?>[] {AuthenticationSessionModel.class},
        (proxy, method, args) -> switch (method.getName()) {
          case "getClientNote" -> client.get(args[0]);
          case "removeClientNote" -> {
            client.remove(args[0]);
            yield null;
          }
          case "getAuthNote" -> steps.get(args[0]);
          case "setAuthNote" -> {
            steps.put((String) args[0], (String) args[1]);
            yield null;
          }
          case "removeAuthNote" -> {
            steps.remove(args[0]);
            yield null;
          }
          default -> throw new AssertionError(method.getName());
        });
  }
}
