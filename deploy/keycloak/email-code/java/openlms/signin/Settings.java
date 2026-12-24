package openlms.signin;

import java.util.Map;

/** The server accepts a whole policy, never a partially applied list of toggles. */
record Settings(boolean password, boolean emailCode, boolean google, boolean sso,
                boolean adminMfa, int version) {
  record Available(boolean emailCode, boolean google, boolean sso) {}

  static Settings parse(Map<String, Object> body) {
    if (body == null || body.size() != 6
        || !(body.get("version") instanceof Integer version) || version < 0
        || !(body.get("password") instanceof Boolean password)
        || !(body.get("emailCode") instanceof Boolean emailCode)
        || !(body.get("google") instanceof Boolean google)
        || !(body.get("sso") instanceof Boolean sso)
        || !(body.get("adminMfa") instanceof Boolean mfa)) return null;
    return new Settings(password, emailCode, google, sso, mfa, version);
  }

  boolean requiresInviteCodes() {
    return emailCode && !password && !google && !sso;
  }

  boolean allowed(Available available, boolean required, int current) {
    return version == current && (!required || adminMfa)
        && (!adminMfa || password)
        && (password || emailCode || google || sso)
        && (!emailCode || available.emailCode())
        && (!google || available.google())
        && (!sso || available.sso());
  }
}
