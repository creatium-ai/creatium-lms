package openlms.signin;

/** Effective local choices for this request. Brokers are enabled directly in Keycloak. */
record LoginOptions(boolean password, boolean code) {
  enum Screen { CODE, PASSWORD, PROVIDERS }

  static LoginOptions resolve(String password, String code, boolean mailReady) {
    return new LoginOptions(allowed(password), mailReady && allowed(code));
  }

  // Missing attributes preserve installations that never changed their settings.
  private static boolean allowed(String value) {
    return value == null || Boolean.parseBoolean(value);
  }

  Screen screen(boolean requestedPassword) {
    if (code && !(requestedPassword && password)) {
      return Screen.CODE;
    }
    return password ? Screen.PASSWORD : Screen.PROVIDERS;
  }
}
