"""Test sign-in passes and emailed codes on a disposable Keycloak with our add-on."""

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from importlib import import_module
from urllib.parse import urlencode
from urllib.request import urlopen

from authenticator_step import require_code_of_admins
from forgot_password import message, reset_page_link
from keycloak_pages import Browser, enter_password, require_signed_in, run
from keycloak_sign_in import (
    CLIENT,
    KC,
    OIDC,
    Form,
    KeycloakAdmin,
    SignIn,
    create_user,
    form_data,
    require_login,
    totp,
)
from mail_catcher import _get, link_in, mails_to

otp = import_module("admin-otp-test")

EMAIL_CODE = os.environ["LMS_EMAIL_CODE"] == "true"
CODE = re.compile(r"\b(\d{6})\b")
GOOGLE = {
    "alias": "google",
    "providerId": "google",
    "enabled": True,
    "displayName": "Google",
    "postBrokerLoginFlowAlias": "LMS after SSO",
    "config": {"clientId": "test", "clientSecret": "test"},
}
admin = KeycloakAdmin().request


def realm(**changes):
    admin("/lms", changes, "PUT")


def person(name, **changes):
    email, password = f"{name}-{secrets.token_hex(3)}@example.test", secrets.token_hex(12)
    user = create_user(admin, email, password)
    if changes:
        admin(f"/lms/users/{user}", changes, "PUT")
    return email, password, user


def ask(email=None):
    browser = Browser()
    attempt = SignIn(browser)
    attempt.start(**({"login_hint": email} if email else {}))
    return browser, attempt


def base64url(data):
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def sign_in_pass(user, seconds=60):
    secret = os.environ["SIGN_IN_ACCOUNTS_CLIENT_SECRET"].encode("utf-8")
    key = hmac.digest(secret, b"open-lms/company-sign-up/sign-in-pass/v1", "sha256")
    expiry = int(time.time()) + seconds
    body = f"{base64url(user.encode('utf-8'))}.{expiry}.{base64url(secrets.token_bytes(16))}"
    mac = hmac.digest(key, body.encode("ascii"), "sha256")
    return f"{body}.{base64url(mac)}"


def authorization(attempt, client=CLIENT):
    return dict(
        **client,
        scope="openid",
        response_type="code",
        response_mode="form_post",
        state=attempt.state,
        code_challenge_method="S256",
        code_challenge=base64url(hashlib.sha256(attempt.verifier.encode()).digest()),
    )


def by_password(email=None):
    browser = Browser()
    attempt = SignIn(browser)
    hint = {"login_hint": email} if email else {}
    body = form_data(**authorization(attempt), **hint, lms_use_password="1")
    browser.open(OIDC + "/auth", body)
    return browser, attempt


def post_pass(email, signed, *, endpoint=OIDC, client=CLIENT):
    # A new browser each time so a session cookie cannot make a replay look successful.
    browser = Browser()
    attempt = SignIn(browser)
    body = form_data(
        **authorization(attempt, client),
        prompt="login",
        login_hint=email,
        lms_sign_in_pass=signed,
    )
    browser.open(endpoint + "/auth", body)
    assert signed not in browser.page.text, "the sign-in page repeated the pass"
    return browser, attempt


def require_fallback(email, signed):
    browser, attempt = post_pass(email, signed)
    if EMAIL_CODE:
        assert 'id="lms-code-form"' in browser.page.text, "expected the emailed code page"
        assert email in browser.page.text, "the emailed code page lost the hint"
    else:
        require_login(browser.page)
        assert f'value="{email}"' in browser.page.text, "the password page lost the hint"
    return browser, attempt


def code_for(email, count=1):
    until = time.time() + 20
    while len(mails := mails_to(email)) < count:
        assert time.time() < until, f"expected {count} mails, found {len(mails)}"
        time.sleep(0.3)
    return CODE.search(_get("/message/" + mails[0])["Text"]).group(1)


def wrong(code, step=1):
    return f"{(int(code) + step) % 1_000_000:06d}"


def said(browser):
    return " ".join(browser.page.says.values())


def require_no_mail(email):
    time.sleep(2)
    assert not mails_to(email), "a code was mailed"


def the_provider_advertises_passes():
    """the ordinary sign-in page tells the web app that it can post a pass"""
    query = urlencode(authorization(SignIn()))
    with urlopen(OIDC + "/auth?" + query, timeout=30) as response:
        assert response.headers.get("X-LMS-Sign-In-Pass") == "1", "missing sign-in pass header"
        by_code = response.headers.get("X-LMS-Code-Sign-In")
        assert by_code == ("1" if EMAIL_CODE else None), "wrong word on accounts without a password"
        first = response.headers.get("X-LMS-Use-Password")
        assert first == ("1" if EMAIL_CODE else None), "wrong word on the password page first"
        page = Form(response)
    if EMAIL_CODE:
        assert 'id="lms-email-code"' in page.text, "expected the email page"
    else:
        require_login(page)


def a_pass_signs_in_once():
    """a pass signs in the right person without another mail, then the usual sign-in works"""
    email, password, user = person("once")
    signed = sign_in_pass(user)
    browser, attempt = post_pass(email, signed)
    otp.check_token(require_signed_in(attempt, browser.page), user, otp=False)
    require_no_mail(email)
    browser, attempt = require_fallback(email, signed)
    if EMAIL_CODE:
        page = browser.submit(code=code_for(email))
    else:
        page = browser.submit(username=email, password=password)
    require_signed_in(attempt, page)


def a_bad_pass_keeps_the_hint():
    """expired, changed and mismatched passes leave the usual sign-in with the email filled in"""
    email, _, user = person("expired")
    require_fallback(email, sign_in_pass(user, seconds=-1))
    body, mac = sign_in_pass(user).rsplit(".", 1)
    changed = "B" if mac[0] == "A" else "A"
    require_fallback(email, f"{body}.{changed}{mac[1:]}")
    other, _, _ = person("other")
    require_fallback(other, sign_in_pass(user))
    if EMAIL_CODE:
        code_for(other)


def a_disabled_account_cannot_use_a_pass():
    """a pass for a disabled account leaves the usual sign-in and sends no mail"""
    email, _, user = person("closed", enabled=False)
    require_fallback(email, sign_in_pass(user))
    require_no_mail(email)


def a_password_works_without_a_pass():
    """without a pass the usual password page still works"""
    email, password, _ = person("ordinary")
    attempt, page = enter_password(email, password)
    require_signed_in(attempt, page)


def the_code_signs_in():
    """the emailed code signs a person in, also with a space in it, and only once"""
    email, _, _ = person("code")
    browser, attempt = ask(email)
    code = code_for(email)
    other, _ = ask()
    other.submit(code=code)
    assert "email" in other.page.inputs, "the code worked in a browser that did not ask for it"
    browser.submit(code="12")
    assert "Enter the 6 digits" in said(browser)
    require_signed_in(attempt, browser.submit(code=f"{code[:3]} {code[3:]}"))
    assert len(mails_to(email)) == 1, "more than one mail was sent"


def a_new_code_ends_the_old_one():
    """a new code ends the one before it"""
    email, _, _ = person("again")
    browser, attempt = ask(email)
    old = code_for(email)
    browser.submit(resend="1")
    assert 'id="lms-code-again"' in browser.page.text, "the new code is not told in the toast"
    assert "aria-describedby='lms-code-again'" in browser.page.text, "the toast is not read out"
    new = code_for(email, 2)
    if new != old:
        browser.submit(code=old)
        assert "isn't right" in said(browser)
    require_signed_in(attempt, browser.submit(code=new))


def guessing_is_limited():
    """after five wrong codes the right one is refused, and only five codes are mailed"""
    email, _, _ = person("guess")
    browser, _ = ask(email)
    code = code_for(email)
    for step in range(1, 6):
        browser.submit(code=wrong(code, step))
    browser.submit(code=code)
    assert "Too many tries" in said(browser)
    for _ in range(6):
        browser.submit(resend="1")
    assert "several codes" in said(browser)
    code_for(email, 5)
    time.sleep(2)
    assert len(mails_to(email)) == 5


def wrong_codes_lock_the_account():
    """a locked account gets no mail and cannot use a pass"""
    email, _, user = person("lock")
    realm(failureFactor=3)
    try:
        browser, _ = ask(email)
        code = code_for(email)
        for step in range(1, 4):
            browser.submit(code=wrong(code, step))
        time.sleep(1)
        browser.submit(code=code)
        assert "isn't right" in said(browser), "a locked account signed in"
        ask(email)
        require_fallback(email, sign_in_pass(user))
        time.sleep(2)
        assert len(mails_to(email)) == 1
    finally:
        realm(failureFactor=30)


def nobody_learns_who_has_an_account():
    """an unknown address gets the same pages and no mail"""
    email, _, _ = person("known")
    unknown = f"unknown-{secrets.token_hex(3)}@example.test"
    known_page, unknown_page = ask(email)[0], ask(unknown)[0]
    code = code_for(email)
    for step in (0, 1, 2):
        if step:
            known_page.submit(code=wrong(code, step))
            unknown_page.submit(code=wrong(code, step))
        assert known_page.page.outline() == unknown_page.page.outline(), "the pages differ"
    require_no_mail(unknown)


def the_password_still_works():
    """a person can choose their password instead"""
    email, password, _ = person("password")
    browser, attempt = ask(email)
    browser.submit(usePassword="1")
    assert "password" in browser.page.inputs
    require_signed_in(attempt, browser.submit(username=email, password=password))


def a_code_can_replace_the_password():
    """the password page offers a code, also after a wrong password, and sends it when asked"""
    email, password, _ = person("instead")
    browser, attempt = ask()
    browser.submit(usePassword="1")
    assert "lms-use-code" in browser.page.text, "the password page does not offer a code"
    browser.submit(username=email, password=password + "x")
    assert "lms-use-code" in browser.page.text, "a wrong password took the offer away"
    browser.submit(useCode="1")
    assert "email" in browser.page.inputs, "expected the email page"
    require_no_mail(email)
    browser.submit(email=email)
    require_signed_in(attempt, browser.submit(code=code_for(email)))


def the_password_page_can_come_first():
    """the web app can open the password page with the email filled in, and no code is mailed"""
    email, password, _ = person("first")
    unknown = f"unknown-{secrets.token_hex(3)}@example.test"
    browser, attempt = by_password(email)
    stranger, _ = by_password(unknown)
    require_login(browser.page)
    assert f'value="{email}"' in browser.page.text, "the password page lost the email"
    assert browser.page.outline() == stranger.page.outline(), "the pages differ"
    browser.submit(username=email, password=password + "x")
    assert "password" in browser.page.inputs, "a wrong password left the password page"
    require_no_mail(email)
    require_no_mail(unknown)
    require_signed_in(attempt, browser.submit(username=email, password=password))
    require_login(by_password()[0].page)


def a_code_is_still_offered_on_the_first_password_page():
    """a person who opened the password page first gets a code when they ask for one"""
    email, _, _ = person("first-code")
    browser, attempt = by_password(email)
    assert "lms-use-code" in browser.page.text, "the password page does not offer a code"
    browser.submit(useCode="1")
    require_signed_in(attempt, browser.submit(code=code_for(email)))
    assert len(mails_to(email)) == 1, "more than one mail was sent"


def the_code_page_comes_back():
    """going to the password and back keeps the code that was sent, and sends no other"""
    email, _, _ = person("back")
    browser, attempt = ask(email)
    code = code_for(email)
    browser.submit(usePassword="1")
    browser.submit(useCode="1")
    require_signed_in(attempt, browser.submit(code=code))
    assert len(mails_to(email)) == 1, "going back sent another mail"


def forgot_password_sends_only_the_link():
    """a reset after a hinted sign-in sends just the link, even on reload"""

    def reset(browser, address):
        link = reset_page_link(browser.submit(usePassword="1"))
        assert link, "the password page has no reset link"
        browser.open(link)
        page = browser.submit(username=address)
        assert message("emailSentMessage") in said(browser)
        assert "email" in page.inputs and "code" not in page.inputs
        assert f'value="{address}"' in page.text
        return page

    unknown = f"unknown-{secrets.token_hex(3)}@example.test"
    other, _ = ask(unknown)
    unknown_page = reset(other, unknown)
    require_login(other.submit(usePassword="1"))
    assert reset_page_link(other.page), "cannot ask for another link"

    email, _, _ = person("reset")
    browser, _ = ask(email)
    code_for(email)  # The original sign-in asked for this one.
    before = set(mails_to(email))
    page = reset(browser, email)
    assert page.outline() == unknown_page.outline()
    # Keycloak replaces the reset POST in browser history with the new sign-in tab's URL.
    reload = re.search(r'history\.replaceState\([^,]+,[^,]+,\s*"([^"]+)"', page.text)
    assert reload, "missing sign-in reload URL"
    browser.open(reload[1])
    browser.submit(email="not an address")
    assert "Enter an email address" in said(browser)
    browser.open(reload[1])
    assert "email" in browser.page.inputs and "code" not in browser.page.inputs
    time.sleep(2)  # A sign-in code would arrive in the background.
    new = set(mails_to(email)) - before
    assert len(new) == 1, f"expected one reset mail, found {len(new)}"
    link_in(_get("/message/" + new.pop())["Text"])
    assert not mails_to(unknown)

    assert "code" in browser.submit(email=email).inputs
    code_for(email, len(before) + 2)
    later = SignIn(browser)
    later.start(login_hint=email)
    require_signed_in(later, browser.submit(code=code_for(email, len(before) + 3)))


def remove_password(user):
    (credential,) = admin(f"/lms/users/{user}/credentials")
    admin(f"/lms/users/{user}/credentials/{credential['id']}", method="DELETE")


def link_google(email, user):
    admin(
        f"/lms/users/{user}/federated-identity/google",
        {"identityProvider": "google", "userId": user, "userName": email},
    )


def a_pass_needs_a_local_account():
    """a missing, passwordless or externally linked account cannot use a pass"""
    require_fallback("missing@example.test", sign_in_pass(secrets.token_hex(16)))
    email, _, user = person("waiting")
    remove_password(user)
    require_fallback(email, sign_in_pass(user))
    email, _, user = person("linked")
    link_google(email, user)
    require_fallback(email, sign_in_pass(user))


def mark(user, role="lms-signs-in-by-code"):
    admin(f"/lms/users/{user}/role-mappings/realm", [admin(f"/lms/roles/{role}")])


def marks_of(user):
    held = admin(f"/lms/users/{user}/role-mappings/realm")
    return {role["name"] for role in held} & {"lms-signs-in-by-code", "lms-invited"}


def without_password(name, role="lms-signs-in-by-code"):
    email, _, user = person(name)
    remove_password(user)
    mark(user, role)
    return email, user


def claims_of(token):
    payload = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))


def a_marked_account_needs_no_password():
    """an account the LMS marked signs in with a pass and with a code, also after a closed tab"""
    email, user = without_password("marked")
    browser, attempt = post_pass(email, sign_in_pass(user))
    otp.check_token(require_signed_in(attempt, browser.page), user, otp=False)
    # A new browser with nothing kept, as after a closed tab.
    browser, attempt = ask(email)
    require_signed_in(attempt, browser.submit(code=code_for(email)))


def an_invited_person_gets_in_with_a_code():
    """an invited person signs in with a code first, and the account is theirs from then on"""
    email, user = without_password("invited", "lms-invited")
    browser, attempt = ask(email)
    code = code_for(email)
    browser.submit(code=wrong(code))
    assert marks_of(user) == {"lms-invited"}, "a wrong code took the account"
    require_signed_in(attempt, browser.submit(code=code))
    assert marks_of(user) == {"lms-signs-in-by-code"}, "an invite link could still open the account"
    linked, user = without_password("invited-linked", "lms-invited")
    link_google(linked, user)
    ask(linked)
    require_no_mail(linked)
    admin_email, user = without_password("invited-admin", "lms-invited")
    make_admin(user)
    browser, _ = ask(admin_email)
    page = browser.submit(code=code_for(admin_email))
    assert "totp" in page.inputs, "an invited admin came in without a second step"


def the_password_page_leads_back_to_a_code():
    """a person without a password who asked for its page is offered a code there, also after a try"""
    email, _ = without_password("no-password")
    browser, attempt = by_password(email)
    assert "lms-use-code" in browser.page.text, "the password page does not offer a code"
    browser.submit(username=email, password="a guess")
    assert "password" in browser.page.inputs, "a wrong password left the password page"
    assert "lms-use-code" in browser.page.text, "no way back to a code after a wrong password"
    browser.submit(useCode="1")
    require_signed_in(attempt, browser.submit(code=code_for(email)))


def the_mark_is_not_enough_on_its_own():
    """a marked account that is linked, closed or marked only through a group gets no code"""
    linked, user = without_password("marked-linked")
    link_google(linked, user)
    require_fallback(linked, sign_in_pass(user))
    closed, user = without_password("marked-closed")
    admin(f"/lms/users/{user}", {"enabled": False}, "PUT")
    member, _, user = person("marked-by-group")
    remove_password(user)
    name = f"marked-{secrets.token_hex(3)}"
    admin("/lms/groups", {"name": name})
    (group,) = admin(f"/lms/groups?search={name}")
    role = [admin("/lms/roles/lms-signs-in-by-code")]
    admin(f"/lms/groups/{group['id']}/role-mappings/realm", role)
    admin(f"/lms/users/{user}/groups/{group['id']}", {}, "PUT")
    ask(closed)
    ask(member)
    for email in (linked, closed, member):
        require_no_mail(email)


def someone_known_proves_it_again():
    """a fresh sign-in mails a code to that person only, and the token carries the new time"""
    email, user = without_password("fresh")
    other, _, _ = person("typed")
    browser, attempt = ask(email)
    first = claims_of(require_signed_in(attempt, browser.submit(code=code_for(email))))
    time.sleep(2)
    again = SignIn(browser)
    again.start(prompt="login")
    assert 'id="lms-code-form"' in browser.page.text, "expected the emailed code page"
    assert "lms-change-email" not in browser.page.text, "a known person could change the address"
    browser.submit(email=other)
    require_no_mail(other)
    code = code_for(email, len(mails_to(email)))
    claims = claims_of(require_signed_in(again, browser.submit(code=code)))
    assert claims["sub"] == user and claims["auth_time"] > first["auth_time"]


def two_step_can_be_turned_on():
    """someone without the admin role turns on an authenticator, and a code then asks for it"""
    email, user = without_password("two-step")
    browser, attempt = ask(email)
    require_signed_in(attempt, browser.submit(code=code_for(email)))
    setup = SignIn(browser)
    setup.start(prompt="login", kc_action="CONFIGURE_TOTP")
    assert 'id="lms-code-form"' in browser.page.text, "the set-up did not ask to sign in again"
    browser.submit(code=code_for(email, 2))
    secret, at = browser.page.fields["totpSecret"], time.time()
    used = totp(secret, at)
    require_signed_in(setup, browser.submit(totp=used, userLabel="CI"))
    challenge, _ = post_pass(email, sign_in_pass(user))
    otp.require_challenge(challenge.page)
    browser, attempt = ask(email)
    browser.submit(code=code_for(email, 3))
    otp.require_challenge(browser.page)
    require_signed_in(attempt, browser.submit(otp=otp.fresh_code(secret, at, used)))


def with_password(email, password):
    browser, attempt = ask()
    browser.submit(usePassword="1")
    return attempt, browser.submit(username=email, password=password)


def a_first_proof_starts_afresh():
    """the first code for an address nobody proved ends the sessions and the password from before"""
    email, password, user = person("unproven", emailVerified=False)
    require_signed_in(*with_password(email, password))
    assert len(admin(f"/lms/users/{user}/sessions")) == 1
    browser, attempt = ask(email)
    claims = claims_of(require_signed_in(attempt, browser.submit(code=code_for(email))))
    assert claims["sub"] == user and claims["email_verified"] is True
    (left,) = admin(f"/lms/users/{user}/sessions")
    assert left["id"] == claims["sid"], "a session from before is still there"
    _, page = with_password(email, password)
    require_login(page)
    # Still an account with a password, so a code goes on working.
    browser, attempt = ask(email)
    require_signed_in(attempt, browser.submit(code=code_for(email, 2)))


def a_proven_account_keeps_its_ways_in():
    """a code for a proven address leaves the password and the other sessions alone"""
    email, password, user = person("proven")
    require_signed_in(*with_password(email, password))
    browser, attempt = ask(email)
    require_signed_in(attempt, browser.submit(code=code_for(email)))
    assert len(admin(f"/lms/users/{user}/sessions")) == 2
    require_signed_in(*with_password(email, password))


def an_unproven_admin_gets_no_code():
    """an admin whose address nobody proved gets no code, and a pass does not let them in"""
    chief, _, user = person("unproven-admin", emailVerified=False)
    make_admin(user)
    require_fallback(chief, sign_in_pass(user))
    require_no_mail(chief)


def only_an_administrator_changes_an_email():
    """the page for a new person's name shows the email, and a changed one is not taken"""
    email, password, user = person("name", requiredActions=["UPDATE_PROFILE"])
    other = f"other-{secrets.token_hex(3)}@example.test"
    browser, attempt = ask()
    browser.submit(usePassword="1")
    browser.submit(username=email, password=password)
    assert "firstName" in browser.page.inputs, "expected the page for the name"
    for mark in ("js/one-name.js?v=", 'id="kc-update-profile-form"', 'id="input-error-container-'):
        assert mark in browser.page.text, f"the page for the name lacks {mark}"
    browser.submit(firstName="New", lastName="Name", email=other)
    assert admin(f"/lms/users/{user}")["email"] == email, "a person changed their own email"
    require_signed_in(attempt, browser.submit(firstName="New", lastName="Name", email=email))
    saved = admin(f"/lms/users/{user}")
    assert (saved["firstName"], saved["email"], saved["emailVerified"]) == ("New", email, True)


def closed_accounts_get_no_code():
    """a disabled account, one that only Google signs in, and one without a password get no code"""
    disabled, _, _ = person("disabled", enabled=False)
    company, _, user = person("google")
    remove_password(user)
    link_google(company, user)
    invited, _, user = person("invited")
    remove_password(user)
    for email in (disabled, company, invited):
        ask(email)
    for email in (disabled, company, invited):
        require_no_mail(email)


def make_admin(user):
    admin(f"/lms/users/{user}/role-mappings/realm", [admin("/lms/roles/lms-admin")])


def an_admin_without_a_second_step_gets_no_code():
    """a new admin's pass goes to authenticator setup, and email alone cannot get them in"""
    email, _, user = person("new-admin")
    make_admin(user)
    browser, _ = post_pass(email, sign_in_pass(user))
    assert "totp" in browser.page.inputs, "expected authenticator setup after the sign-up pass"
    member, _, user = person("group-admin")
    name = f"admins-{secrets.token_hex(3)}"
    admin("/lms/groups", {"name": name})
    (group,) = admin(f"/lms/groups?search={name}")
    admin(f"/lms/groups/{group['id']}/role-mappings/realm", [admin("/lms/roles/lms-admin")])
    admin(f"/lms/users/{user}/groups/{group['id']}", {}, "PUT")
    ask(email)
    ask(member)
    require_no_mail(email)
    require_no_mail(member)


def someone_made_admin_in_the_meantime():
    """a code that was mailed before the person became an admin no longer works"""
    email, _, user = person("promoted")
    browser, _ = ask(email)
    code = code_for(email)
    make_admin(user)
    browser.submit(code=code)
    assert "isn't right" in said(browser), "the code let a new admin in"


def an_admin_needs_the_second_step():
    """an admin must enter the code from their app after either a pass or an emailed code"""
    email, password, user = person("admin")
    make_admin(user)
    browser, attempt = ask()
    browser.submit(usePassword="1")
    page = browser.submit(username=email, password=password)
    assert "totp" in page.inputs, "expected the page that sets up a second step"
    assert "lms-use-code" not in page.text, "the second step offers a code instead"
    secret, at = page.fields["totpSecret"], time.time()
    used = totp(secret, at)
    require_signed_in(attempt, attempt.session.submit(totp=used, userLabel="CI"))
    challenge, _ = post_pass(email, sign_in_pass(user))
    otp.require_challenge(challenge.page)
    challenge, _ = by_password(email)
    otp.require_challenge(challenge.submit(username=email, password=password))
    browser, attempt = ask(email)
    browser.submit(code=code_for(email))
    assert "otp" in browser.page.inputs, "the second step was not asked"
    assert "totp" not in browser.page.inputs, "a second step could be set up"
    require_signed_in(attempt, browser.submit(otp=otp.fresh_code(secret, at, used)))
    assert len(mails_to(email)) == 1, "a pass sent another mail"


def nobody_is_asked_unless_the_install_requires_it():
    """with REQUIRE_ADMIN_MFA off an admin with an authenticator needs only the emailed code, a
    pass or a password, an invited admin only the code, and with it on the first is asked again"""
    email, password, user = person("leftover")
    make_admin(user)
    browser, attempt = by_password(email)
    page = browser.submit(username=email, password=password)
    secret, at = page.fields["totpSecret"], time.time()
    used = totp(secret, at)
    require_signed_in(attempt, browser.submit(totp=used, userLabel="CI"))
    bare, _, bare_user = person("bare-admin")
    make_admin(bare_user)
    waiting, waiting_password, _ = person("waiting", requiredActions=["CONFIGURE_TOTP"])
    invited, invited_user = without_password("invited-admin-off", "lms-invited")
    make_admin(invited_user)
    before = admin(f"/lms/users/{user}/credentials")

    require_code_of_admins(False)
    try:
        for who, their_id in ((email, user), (bare, bare_user)):
            browser, attempt = ask(who)
            token = require_signed_in(attempt, browser.submit(code=code_for(who)))
            otp.check_token(token, their_id, otp=False)
            browser, attempt = post_pass(who, sign_in_pass(their_id))
            require_signed_in(attempt, browser.page)
        require_signed_in(*with_password(email, password))
        require_signed_in(*with_password(waiting, waiting_password))
        browser, attempt = ask(invited)
        token = require_signed_in(attempt, browser.submit(code=code_for(invited)))
        otp.check_token(token, invited_user, otp=False)
        assert marks_of(invited_user) == {"lms-signs-in-by-code"}, "the invite was not used up"
        # While the start script is still switching the parts, the stricter rule counts.
        between, _, between_user = person("between")
        make_admin(between_user)
        kept = admin("/lms")["attributes"]
        realm(attributes=kept | {"lms.authenticator-step": "changing"})
        ask(between)
        require_no_mail(between)
        realm(attributes=kept)
        ask(between)
        code_for(between)
    finally:
        require_code_of_admins(True)

    assert admin(f"/lms/users/{user}/credentials") == before, "the authenticator changed"
    roles = [role["name"] for role in admin(f"/lms/users/{user}/role-mappings/realm")]
    assert "lms-admin" in roles, "the role was taken away"
    browser, attempt = ask(email)
    browser.submit(code=code_for(email, 2))
    otp.require_challenge(browser.page)
    require_signed_in(attempt, browser.submit(otp=otp.fresh_code(secret, at, used)))


def keycloaks_own_administrators_use_their_password():
    """Keycloak's own realm still asks for a password even with a signed pass"""
    admin("/master", {"smtpServer": MAIL}, "PUT")
    (account,) = admin("/master/users?username=admin&exact=true")
    email = "realm-admin@example.test"
    admin(
        f"/master/users/{account['id']}",
        {"email": email, "emailVerified": True, "firstName": "Test", "lastName": "Admin"},
        "PUT",
    )
    browser, _ = post_pass(
        email,
        sign_in_pass(account["id"]),
        endpoint=KC + "/realms/master/protocol/openid-connect",
        client={"client_id": "account-console", "redirect_uri": KC + "/realms/master/account/"},
    )
    assert "password" in browser.page.inputs and "lms-email-code" not in browser.page.text


def no_mail_server_no_code():
    """without a mail server people get the password page"""
    email, password, _ = person("no-mail")
    realm(smtpServer={})
    try:
        assert "lms-use-code" not in ask()[0].page.text, "a code is offered without a mail server"
        attempt, page = enter_password(email, password)
        require_signed_in(attempt, page)
    finally:
        realm(smtpServer=MAIL)


MAIL = {
    "host": os.environ.get("TEST_SMTP_HOST", "mail"),
    "port": os.environ.get("TEST_SMTP_PORT", "1025"),
    "from": "no-reply@example.test",
}
# These checks are quicker than a person, which Keycloak would take for guessing.
realm(smtpServer=MAIL, emailTheme="open-lms", resetPasswordAllowed=True, quickLoginCheckMilliSeconds=0)
admin("/lms/identity-provider/instances", GOOGLE)
pass_checks = [
    the_provider_advertises_passes,
    a_pass_signs_in_once,
    a_bad_pass_keeps_the_hint,
    a_disabled_account_cannot_use_a_pass,
]
if not EMAIL_CODE:
    run("email code off", [*pass_checks, a_pass_needs_a_local_account, a_password_works_without_a_pass])

run(
    "email code",
    [
        *pass_checks,
        the_code_signs_in,
        a_new_code_ends_the_old_one,
        guessing_is_limited,
        wrong_codes_lock_the_account,
        nobody_learns_who_has_an_account,
        the_password_still_works,
        a_code_can_replace_the_password,
        the_password_page_can_come_first,
        a_code_is_still_offered_on_the_first_password_page,
        the_code_page_comes_back,
        forgot_password_sends_only_the_link,
        closed_accounts_get_no_code,
        a_first_proof_starts_afresh,
        a_proven_account_keeps_its_ways_in,
        an_unproven_admin_gets_no_code,
        only_an_administrator_changes_an_email,
        a_marked_account_needs_no_password,
        an_invited_person_gets_in_with_a_code,
        the_password_page_leads_back_to_a_code,
        the_mark_is_not_enough_on_its_own,
        someone_known_proves_it_again,
        an_admin_without_a_second_step_gets_no_code,
        someone_made_admin_in_the_meantime,
        keycloaks_own_administrators_use_their_password,
        no_mail_server_no_code,
        # This waits for a fresh OTP. Finish the admin API calls before its token expires.
        an_admin_needs_the_second_step,
        two_step_can_be_turned_on,
        nobody_is_asked_unless_the_install_requires_it,
    ],
)
