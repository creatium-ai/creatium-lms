package openlms.signin;

import jakarta.ws.rs.core.MultivaluedMap;
import jakarta.ws.rs.core.Response;
import java.time.Instant;
import org.jboss.logging.Logger;
import org.keycloak.Config;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.AuthenticationFlowError;
import org.keycloak.authentication.AuthenticatorUtil;
import org.keycloak.authentication.authenticators.browser.UsernamePasswordForm;
import org.keycloak.cookie.CookieProvider;
import org.keycloak.events.Details;
import org.keycloak.events.Errors;
import org.keycloak.forms.login.LoginFormsProvider;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.SingleUseObjectProvider;
import org.keycloak.models.UserModel;
import org.keycloak.models.utils.FormMessage;
import org.keycloak.protocol.oidc.OIDCLoginProtocol;
import org.keycloak.services.messages.Messages;
import org.keycloak.sessions.AuthenticationSessionModel;

/**
 * Accepts a one-time sign-up pass, then offers the usual emailed code or password.
 *
 * <p>The pages never say whether an address has an account: they look the same, and the mail goes
 * out in the background, so the time they take says nothing either.
 */
final class EmailCodeForm extends UsernamePasswordForm {
  private static final Logger LOG = Logger.getLogger(EmailCodeForm.class);
  private static final String BY_PASSWORD = "lms.email-code.by-password";
  private static final String RESET_ADDRESS = "lms.email-code.reset-address";
  private static final int LONGEST_ADDRESS = 254;
  private final boolean byEmail;

  EmailCodeForm(KeycloakSession session, boolean byEmail) {
    super(session);
    this.byEmail = byEmail;
  }

  @Override
  public void authenticate(AuthenticationFlowContext context) {
    if (signedInAfterSignUp(context)) {
      return;
    }
    if (!byCode(context)) {
      passwordPage(context);
      super.authenticate(context);
      return;
    }
    CodeAccount.advertise(context);
    if (afterPasswordReset(context)) {
      context.challenge(emailPage(context, null));
      return;
    }
    startWithCode(context);
  }

  /** The reset fork inherits the login hint. Show the address form until a code is asked for. */
  private static boolean afterPasswordReset(AuthenticationFlowContext context) {
    AuthenticationSessionModel attempt = context.getAuthenticationSession();
    if (!AuthenticatorUtil.isForkedFlow(attempt)) {
      return false;
    }
    // form() displays and consumes the forwarded message, so remember the page for reloads.
    FormMessage success = context.getForwardedSuccessMessage();
    if (success != null && Messages.EMAIL_SENT.equals(success.getMessage())) {
      var request = context.getHttpRequest();
      String typed = "POST".equals(request.getHttpMethod())
          ? request.getDecodedFormParameters().getFirst("username") : null;
      attempt.setAuthNote(RESET_ADDRESS, isAddress(typed) ? typed.trim() : "");
    }
    return attempt.getAuthNote(RESET_ADDRESS) != null;
  }

  /** The page to type a code in, or before it the one to type an address in. */
  private void startWithCode(AuthenticationFlowContext context) {
    SentCode sent = SentCode.in(context.getAuthenticationSession());
    if (sent != null) {
      // A reload of the page. It must not send another mail.
      context.challenge(codePage(context, sent.address()));
      return;
    }
    if (context.getUser() != null) {
      send(context, context.getUser().getEmail());
      return;
    }
    String hint = context.getAuthenticationSession().getClientNote(OIDCLoginProtocol.LOGIN_HINT_PARAM);
    if (isAddress(hint)) {
      send(context, hint.trim());
    } else {
      context.challenge(emailPage(context, null));
    }
  }

  private static boolean adminRealm(RealmModel realm) {
    return "master".equals(realm.getName()) || Config.getAdminRealm().equals(realm.getName());
  }

  /** Before even looking at the email hint: a good pass must never send a second email. */
  private static boolean signedInAfterSignUp(AuthenticationFlowContext context) {
    AuthenticationSessionModel attempt = context.getAuthenticationSession();
    String text = attempt.getClientNote(SignInPass.NOTE);
    if (text != null) {
      attempt.removeClientNote(SignInPass.NOTE);
    }
    String secret = System.getenv("SIGN_IN_ACCOUNTS_CLIENT_SECRET");
    boolean supported = !adminRealm(context.getRealm())
        && "lms-web".equals(attempt.getClient().getClientId())
        && secret != null && !secret.isBlank()
        && context.getSession().getProvider(CookieProvider.class) instanceof SignInCookieFactory.SignInCookies;
    if (text == null) {
      // The web app checks the public sign-in page before sending a pass to this server.
      if (supported) {
        context.getSession().getContext().getHttpResponse().setHeader("X-LMS-Sign-In-Pass", "1");
      }
      return false;
    }
    UserModel person = null;
    if (supported && context.getUser() == null) {
      try {
        person = takePass(context, text, secret);
      } catch (RuntimeException unavailable) {
        // A lookup or the single-use store failed. Never log the exception or its inputs.
      }
    }
    if (person == null) {
      LOG.warn("Company sign-up pass refused. Continuing with normal sign-in.");
      return false;
    }
    context.setUser(person);
    context.success();
    return true;
  }

  private static UserModel takePass(AuthenticationFlowContext context, String text, String secret) {
    SignInPass pass = SignInPass.verify(text, secret, Instant.now().getEpochSecond());
    String hint = context.getAuthenticationSession().getClientNote(OIDCLoginProtocol.LOGIN_HINT_PARAM);
    if (pass == null || !isAddress(hint)) {
      return null;
    }
    KeycloakSession session = context.getSession();
    SingleUseObjectProvider used = session.getProvider(SingleUseObjectProvider.class);
    if (!used.putIfAbsent("lms-sign-in-pass:" + pass.nonce(), SignInPass.SECONDS)) {
      return null;
    }
    UserModel person = session.users().getUserById(context.getRealm(), pass.userId());
    return CodeAccount.mayUsePass(context, person) && hint.trim().equalsIgnoreCase(person.getEmail())
        ? person
        : null;
  }

  @Override
  public void action(AuthenticationFlowContext context) {
    MultivaluedMap<String, String> form = context.getHttpRequest().getDecodedFormParameters();
    AuthenticationSessionModel attempt = context.getAuthenticationSession();
    if (form.containsKey("useCode") && codeIsOffered(context)) {
      attempt.removeAuthNote(BY_PASSWORD);
      startWithCode(context);
      return;
    }
    if (!byCode(context)) {
      passwordPage(context);
      super.action(context);
      return;
    }
    SentCode sent = SentCode.in(attempt);
    if (form.containsKey("usePassword")) {
      attempt.setAuthNote(BY_PASSWORD, "true");
      passwordPage(context);
      super.authenticate(context);
    } else if (context.getUser() != null && (sent == null || form.containsKey("resend"))) {
      // Someone known proves it again. The code goes to their own address, never to a typed one.
      send(context, context.getUser().getEmail());
    } else if (context.getUser() != null) {
      check(context, sent, form.getFirst("code"));
    } else if (form.containsKey("changeEmail")) {
      SentCode.forget(attempt);
      context.challenge(emailPage(context, null));
    } else if (form.containsKey("email")) {
      String address = form.getFirst("email");
      if (isAddress(address)) {
        send(context, address.trim());
      } else {
        context.challenge(emailPage(context, "emailCodeInvalidEmail"));
      }
    } else if (sent == null) {
      context.challenge(emailPage(context, null));
    } else if (form.containsKey("resend")) {
      send(context, sent.address());
    } else {
      check(context, sent, form.getFirst("code"));
    }
  }

  /**
   * A person who is known already, and only proves it again, gets a code if they may use one.
   * Keycloak's own administrators always use the password page: their realm has no second step.
   */
  private boolean codeIsOffered(AuthenticationFlowContext context) {
    return byEmail && !adminRealm(context.getRealm())
        && (context.getUser() == null || knownMayUseCode(context))
        && CodeMail.canSend(context.getRealm());
  }

  private boolean byCode(AuthenticationFlowContext context) {
    return codeIsOffered(context)
        && context.getAuthenticationSession().getAuthNote(BY_PASSWORD) == null;
  }

  /**
   * Lets the theme's footer.ftl add "Email me a code instead" to Keycloak's own password page. The
   * value names this step, so that a later page drawn in the same request does not show it.
   */
  private void passwordPage(AuthenticationFlowContext context) {
    if (codeIsOffered(context)) {
      context.form().setAttribute("lmsCodeInstead", context.getExecution().getId());
    }
  }

  private static boolean knownMayUseCode(AuthenticationFlowContext context) {
    UserModel known = context.getUser();
    return isAddress(known.getEmail()) && CodeAccount.mayUseCode(context, known);
  }

  private static boolean isAddress(String text) {
    return text != null
        && text.length() <= LONGEST_ADDRESS
        && text.trim().matches("[^\\s@<>\"]+@[^\\s@<>\"]+");
  }

  private void send(AuthenticationFlowContext context, String address) {
    UserModel person = find(context, address);
    Limits limits = new Limits(context.getSession(), context.getRealm());
    if (!limits.maySend(person == null ? address.toLowerCase() : person.getId())) {
      boolean waiting = SentCode.in(context.getAuthenticationSession()) != null;
      context.challenge(
          waiting
              ? codeForm(context, address).setError("emailCodeTooMany").createForm("sign-in-code.ftl")
              : emailPage(context, "emailCodeTooMany"));
      return;
    }
    context.getAuthenticationSession().removeAuthNote(RESET_ADDRESS);
    boolean again = SentCode.in(context.getAuthenticationSession()) != null;
    String code = SentCode.make(context.getAuthenticationSession(), address, person);
    if (CodeAccount.mayUseCode(context, person)) {
      CodeMail.sendLater(context.getSession(), context.getRealm(), person, code);
    }
    LoginFormsProvider page = codeForm(context, address);
    if (again) {
      page.setSuccess("emailCodeSentAgain");
    }
    context.challenge(page.createForm("sign-in-code.ftl"));
  }

  private void check(AuthenticationFlowContext context, SentCode sent, String typed) {
    UserModel person = sent.personId() == null
        ? null
        : context.getSession().users().getUserById(context.getRealm(), sent.personId());
    if (!SentCode.isCode(typed)) {
      // A slip, not a guess, so it costs no try.
      context.challenge(codeForm(context, sent.address())
          .addError(new FormMessage("code", "emailCodeSixDigits"))
          .createForm("sign-in-code.ftl"));
      return;
    }
    if (sent.isOver()) {
      refuse(context, sent, null, "emailCodeExpired");
      return;
    }
    Limits limits = new Limits(context.getSession(), context.getRealm());
    String from = context.getConnection().getRemoteAddr();
    if (limits.guessedTooOften(from)) {
      refuse(context, sent, null, "emailCodeTooManyWrong");
      return;
    }
    if (!limits.mayTry(sent.id())) {
      refuse(context, sent, null, "emailCodeTooManyTries");
      return;
    }
    // The address is compared again: it can have been given to someone else in the meantime.
    boolean right = sent.matches(typed)
        && CodeAccount.mayUseCode(context, person)
        && (context.getUser() == null || context.getUser().getId().equals(person.getId()))
        && sent.address().equalsIgnoreCase(person.getEmail());
    if (!right) {
      limits.wrongGuess(from);
      refuse(context, sent, person, "emailCodeWrong");
      return;
    }
    SentCode.forget(context.getAuthenticationSession());
    context.setUser(person);
    // The code came from this address, which is all that Keycloak's own check asks.
    person.setEmailVerified(true);
    context.getEvent().user(person).detail(Details.USERNAME, person.getUsername());
    context.success();
  }

  private void refuse(AuthenticationFlowContext context, SentCode sent, UserModel person, String message) {
    context.getEvent().detail(Details.USERNAME, sent.address());
    if (person == null) {
      context.getEvent().error(Errors.INVALID_USER_CREDENTIALS);
    } else {
      context.getEvent().user(person).error(Errors.INVALID_USER_CREDENTIALS);
      // Keycloak counts a wrong code for this person like a wrong password.
      context.getAuthenticationSession().setAuthNote(ATTEMPTED_USERNAME, person.getUsername());
    }
    context.failureChallenge(
        AuthenticationFlowError.INVALID_CREDENTIALS,
        codeForm(context, sent.address())
            .addError(new FormMessage("code", message))
            .createForm("sign-in-code.ftl"));
  }

  private static UserModel find(AuthenticationFlowContext context, String address) {
    return context.getRealm().isLoginWithEmailAllowed()
        ? context.getSession().users().getUserByEmail(context.getRealm(), address)
        : null;
  }

  private static Response emailPage(AuthenticationFlowContext context, String problem) {
    LoginFormsProvider form = context.form();
    if (problem != null) {
      form.addError(new FormMessage("email", problem));
    } else {
      form.setAttribute("resetAddress", context.getAuthenticationSession().getAuthNote(RESET_ADDRESS));
    }
    return form.createForm("sign-in-email.ftl");
  }

  private static LoginFormsProvider codeForm(AuthenticationFlowContext context, String address) {
    return context.form()
        .setAttribute("emailCodeAddress", address)
        .setAttribute("knownPerson", context.getUser() != null);
  }

  private static Response codePage(AuthenticationFlowContext context, String address) {
    return codeForm(context, address).createForm("sign-in-code.ftl");
  }
}
