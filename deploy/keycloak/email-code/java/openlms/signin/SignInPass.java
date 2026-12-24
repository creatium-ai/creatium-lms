package openlms.signin;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.keycloak.protocol.oidc.endpoints.AuthorizationEndpoint;

/**
 * Proof that the API just created this account, with its first password or marked to sign in by code,
 * or that a code from its mailbox was just typed on the sign-up page.
 */
record SignInPass(String userId, String nonce) {
  static final String NOTE =
      AuthorizationEndpoint.LOGIN_SESSION_NOTE_ADDITIONAL_REQ_PARAMS_PREFIX + "lms_sign_in_pass";
  static final int SECONDS = 60;
  private static final String PURPOSE = "open-lms/company-sign-up/sign-in-pass/v1";
  private static final Pattern FORMAT = Pattern.compile(
      "([A-Za-z0-9_-]{1,176})\\.([0-9]{10})\\.([A-Za-z0-9_-]{22})\\.([A-Za-z0-9_-]{43})");

  static SignInPass verify(String text, String secret, long now) {
    if (secret == null || secret.isBlank()) {
      return null;
    }
    var parts = FORMAT.matcher(text);
    if (!parts.matches()) {
      return null;
    }
    long expires = Long.parseLong(parts.group(2));
    if (expires <= now || expires > now + SECONDS) {
      return null;
    }
    try {
      byte[] key = hmac(secret.getBytes(StandardCharsets.UTF_8), PURPOSE);
      byte[] mac = hmac(key, text.substring(0, parts.end(3)));
      byte[] expected = Base64.getUrlEncoder().withoutPadding().encode(mac);
      if (!MessageDigest.isEqual(expected, parts.group(4).getBytes(StandardCharsets.US_ASCII))) {
        return null;
      }
      String id = new String(Base64.getUrlDecoder().decode(parts.group(1)), StandardCharsets.UTF_8);
      return new SignInPass(id, parts.group(3));
    } catch (GeneralSecurityException | IllegalArgumentException invalid) {
      return null;
    }
  }

  private static byte[] hmac(byte[] key, String message) throws GeneralSecurityException {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, mac.getAlgorithm()));
    return mac.doFinal(message.getBytes(StandardCharsets.UTF_8));
  }
}
