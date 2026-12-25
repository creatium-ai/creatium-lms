package openlms.signin;

/**
 * Who may sign in with an emailed code or a sign-up pass, told from facts about their account.
 *
 * <p>An account without a password is let in only by the explicit mark, the
 * one for invited people included. Someone whom a school, a company or Google signs in has no
 * password either: for them the missing password must keep the code away.
 *
 * @param usable enabled, not locked, and kept here instead of in a directory
 * @param marked holds the "signs in by code" or "invited" role itself, not through a group
 * @param linked a school, a company or Google can sign this account in
 * @param needsSecondStep an admin has to enter the code of an authenticator to sign in
 * @param verified the address of the account was proven to be its owner's
 */
record AccountRules(
    boolean usable, boolean password, boolean marked, boolean linked, boolean admin, boolean secondStep,
    boolean needsSecondStep, boolean verified) {

  /** Signs in here, not somewhere else. A link ends the mark: closing the account there must be enough. */
  private boolean signsInHere() {
    return usable && (password || byCodeOnly());
  }

  private boolean byCodeOnly() {
    return !password && marked && !linked;
  }

  /** A pass proves nothing about the address, so it opens only an account that was proven before. */
  boolean mayUsePass() {
    return signsInHere() && !linked && verified;
  }

  /**
   * An account that must use an authenticator (the admin role) needs it set up already. Keycloak
   * would else let whoever reads the mailbox set it up, which "Forgot password?" refuses too.
   * Someone without a password has no other way in, so the first code leads to that set-up. An
   * install that asks nobody for an authenticator has no set-up to keep away.
   * An administrator's address must be proven already, or a mailbox alone would give that role. So
   * must one with an authenticator, because the first proof of an address starts the account afresh.
   */
  boolean mayUseCode() {
    return signsInHere()
        && (verified || !secondStep)
        && (!admin || (verified && (secondStep || byCodeOnly() || !needsSecondStep)));
  }
}
