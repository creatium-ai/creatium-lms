package openlms.signin;

/** Every combination of facts about an account, checked against the rules in plain words. */
public final class AccountRulesTest {
  public static void main(String[] args) {
    for (int bits = 0; bits < 256; bits++) {
      check(new AccountRules(on(bits, 0), on(bits, 1), on(bits, 2), on(bits, 3), on(bits, 4), on(bits, 5),
          on(bits, 6), on(bits, 7)));
    }
    AccountRules unmarked = new AccountRules(true, false, false, false, false, false, true, true);
    assert !unmarked.mayUseCode() && !unmarked.mayUsePass() : "no password is not a mark";
    AccountRules signedUp = new AccountRules(true, false, true, false, false, false, true, true);
    assert signedUp.mayUseCode() && signedUp.mayUsePass();
    AccountRules linkedLater = new AccountRules(true, false, true, true, false, false, true, true);
    assert !linkedLater.mayUseCode() && !linkedLater.mayUsePass() : "a link ends the mark";
    AccountRules required = new AccountRules(true, false, true, false, true, false, true, true);
    assert required.mayUseCode() : "a marked admin has no other way to the authenticator set-up";
    AccountRules passwordAdmin = new AccountRules(true, true, true, false, true, false, true, true);
    assert !passwordAdmin.mayUseCode() : "with a password, the mailbox must not lead to that set-up";
    AccountRules noStep = new AccountRules(true, true, false, false, true, false, false, true);
    assert noStep.mayUseCode() && noStep.mayUsePass() : "nobody is asked for an authenticator";
    assert new AccountRules(true, true, false, false, true, true, true, true).mayUseCode();
    assert new AccountRules(true, true, false, true, false, false, true, true).mayUseCode();
  }

  private static boolean on(int bits, int place) {
    return (bits >> place & 1) == 1;
  }

  private static void check(AccountRules a) {
    if (!a.usable()) {
      assert !a.mayUseCode() && !a.mayUsePass() : "a closed or locked account: " + a;
    }
    if (!a.password() && !a.marked()) {
      assert !a.mayUseCode() && !a.mayUsePass() : "neither a password nor the mark: " + a;
    }
    if (a.linked()) {
      assert !a.mayUsePass() : "a pass for a linked account: " + a;
    }
    if (a.password() && a.admin() && !a.secondStep() && a.needsSecondStep()) {
      assert !a.mayUseCode() : "email alone reached the authenticator set-up: " + a;
    }
    if (!a.verified()) {
      assert !a.mayUsePass() : "a pass for an address nobody proved: " + a;
      assert !a.mayUseCode() || !a.admin() && !a.secondStep() : "a first proof for this account: " + a;
    }
    if (a.usable() && a.password() && !a.admin() && (a.verified() || !a.secondStep())) {
      assert a.mayUseCode() : "someone with a password gets both ways: " + a;
    }
  }
}
