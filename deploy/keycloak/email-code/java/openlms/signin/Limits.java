package openlms.signin;

import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.SingleUseObjectProvider;

/**
 * How often a code may be sent and tried. Each time takes one of a few places, and a place can be
 * taken only once, so many requests at the same moment get no more than one after the other.
 */
record Limits(KeycloakSession session, RealmModel realm) {
  private static final int SENDS = 5;
  private static final int SENDS_SECONDS = 30 * 60;
  private static final int TRIES = 5;
  private static final int WRONG = 100;
  private static final int WRONG_SECONDS = 30 * 60;

  /** Counts for the person or address, in every browser together. */
  boolean maySend(String whom) {
    return takePlace("send:" + realm.getId() + ":" + whom, SENDS, SENDS_SECONDS);
  }

  /** Counts for one code. */
  boolean mayTry(String codeId) {
    return takePlace("try:" + codeId, TRIES, SentCode.MINUTES * 60);
  }

  /**
   * Counts wrong codes from one network address, for every account together. Without it, a few
   * guesses at each of very many accounts would add up. High enough for a school behind one address.
   */
  boolean guessedTooOften(String from) {
    // Places fill in order, so the last one taken means all of them are.
    return session.getProvider(SingleUseObjectProvider.class)
        .contains("lms-email-code:" + wrongFrom(from) + ":" + (WRONG - 1));
  }

  void wrongGuess(String from) {
    takePlace(wrongFrom(from), WRONG, WRONG_SECONDS);
  }

  private String wrongFrom(String from) {
    return "wrong:" + realm.getId() + ":" + from;
  }

  private boolean takePlace(String what, int places, int seconds) {
    SingleUseObjectProvider taken = session.getProvider(SingleUseObjectProvider.class);
    for (int place = 0; place < places; place++) {
      if (taken.putIfAbsent("lms-email-code:" + what + ":" + place, seconds)) {
        return true;
      }
    }
    return false;
  }
}
