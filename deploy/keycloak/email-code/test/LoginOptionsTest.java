package openlms.signin;

/** Run with javac --release 21 -d out java/openlms/signin/LoginOptions.java test/LoginOptionsTest.java
 * and java -ea -cp out openlms.signin.LoginOptionsTest. */
public final class LoginOptionsTest {
  public static void main(String[] args) {
    assert LoginOptions.resolve(null, null, false).password();
    assert LoginOptions.resolve(null, null, true).code();
    assert !LoginOptions.resolve("false", "true", false).password();
    assert !LoginOptions.resolve("false", "true", false).code();
    assert !LoginOptions.resolve("invalid", "invalid", true).password();
    for (int mask = 1; mask < 16; mask++) {
      boolean password = (mask & 1) != 0;
      boolean code = (mask & 2) != 0;
      LoginOptions options = LoginOptions.resolve(String.valueOf(password), String.valueOf(code), true);
      assert options.password() == password;
      assert options.code() == code;
      assert options.screen(false) == (code ? LoginOptions.Screen.CODE :
          password ? LoginOptions.Screen.PASSWORD : LoginOptions.Screen.PROVIDERS);
      // Stale password selections must never re-enable a disabled method.
      assert options.screen(true) == (password ? LoginOptions.Screen.PASSWORD :
          code ? LoginOptions.Screen.CODE : LoginOptions.Screen.PROVIDERS);
    }
  }
}
