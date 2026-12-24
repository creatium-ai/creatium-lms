package openlms.signin;

import java.io.IOException;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Properties;
import org.keycloak.models.ClientModel;
import org.keycloak.sessions.AuthenticationSessionModel;

/** The API checks this same example. Run against the compiled add-on at image build time. */
public final class SignInPassTest {
  public static void main(String[] args) throws IOException {
    Properties vector = new Properties();
    try (var input = Files.newInputStream(Path.of(args[0]))) {
      vector.load(input);
    }
    String pass = vector.getProperty("pass");
    String secret = vector.getProperty("secret");
    long expires = Long.parseLong(vector.getProperty("expires"));
    SignInPass expected = new SignInPass(vector.getProperty("userId"), vector.getProperty("nonce"));
    assert expected.equals(SignInPass.verify(pass, secret, expires - 60));
    assert expected.equals(SignInPass.verify(pass, secret, expires - 1));
    assert SignInPass.verify(pass, secret, expires) == null;
    assert SignInPass.verify(pass, secret, expires - 61) == null;
    assert SignInPass.verify(pass, secret + "x", expires - 1) == null;
    assert SignInPass.verify(pass, null, expires - 1) == null;
    assert SignInPass.verify(pass, "  ", expires - 1) == null;
    assert SignInPass.verify("not.a.pass", secret, expires - 1) == null;
    // A change to an unused base64 bit would survive a comparison of decoded MACs.
    assert SignInPass.verify(pass.substring(0, pass.length() - 1) + "J", secret, expires - 1) == null;
    checkRestartCookie(pass);
  }

  private static void checkRestartCookie(String pass) {
    var notes = Map.of(SignInPass.NOTE, pass, "state", "keep", "login_hint", "ada@example.test");
    var loader = SignInPassTest.class.getClassLoader();
    var client = Proxy.newProxyInstance(loader, new Class<?>[] {ClientModel.class},
        (proxy, method, args) -> "lms-web");
    var session = (AuthenticationSessionModel) Proxy.newProxyInstance(
        loader, new Class<?>[] {AuthenticationSessionModel.class}, (proxy, method, args) ->
            switch (method.getName()) {
              case "getClient" -> client;
              case "getClientNotes" -> notes;
              default -> null;
            });
    var cookie = SignInCookieFactory.restartWithoutPass(session);
    assert cookie.getNotes().equals(Map.of("state", "keep", "login_hint", "ada@example.test"));
    assert session.getClientNotes().containsKey(SignInPass.NOTE);
  }
}
