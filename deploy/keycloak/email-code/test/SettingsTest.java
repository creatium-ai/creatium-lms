package openlms.signin;

import java.util.Map;

/** Run with java -ea. A write must leave at least one usable method. */
public final class SettingsTest {
  public static void main(String[] args) {
    var all = new Settings.Available(true, true, true);
    var none = new Settings.Available(false, false, false);
    for (int i = 0; i < 16; i++) {
      var input = Map.<String, Object>of(
          "password", (i & 1) > 0, "emailCode", (i & 2) > 0, "google", (i & 4) > 0,
          "sso", (i & 8) > 0, "adminMfa", false, "version", 1);
      var change = Settings.parse(input);
      assert change.allowed(all, false, 1) == (i != 0);
      assert change.requiresInviteCodes() == (i == 2);
      assert change.allowed(none, false, 1) == (i == 1);
      assert !change.allowed(all, true, 1);
      assert !change.allowed(all, false, 2);
    }
    assert Settings.parse(Map.of("password", "true")) == null;
    assert !new Settings(false, true, false, false, true, 1).allowed(all, false, 1);
    assert new Settings(true, true, false, false, true, 1).allowed(all, true, 1);
    System.out.println("Settings: 16 combinations, availability, MFA floor and version passed");
  }
}
