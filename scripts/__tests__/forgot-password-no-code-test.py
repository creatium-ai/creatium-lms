"""Where the install asks nobody for a one-time code, a leftover one does not block a reset."""

from importlib import import_module

from authenticator_step import require_code_of_admins, run_start_script
from forgot_password import (
    admin,
    choose,
    credentials,
    new_password,
    new_person,
    open_mailed_link,
    require_done,
    require_new_password_page,
)
from keycloak_pages import enter_password, require_signed_in, run

codes = import_module("forgot-password-code-test")


def reset_by_link(email):
    browser = open_mailed_link(email)
    require_new_password_page(browser.page)
    new = new_password()
    require_done(choose(browser, new))
    require_signed_in(*enter_password(email, new))


def nobody_is_asked():
    """an admin with a code, and one without, reset with only the link, and keep what they had"""
    password = new_password()
    leftover, user = new_person("leftover-admin", password)
    codes.make_admin(user)
    codes.set_up_codes(leftover, password)
    before = credentials(user, "otp")
    # Someone else for the last check: nobody is mailed a second link so soon after the first.
    asked, asked_user = new_person("asked-again-admin", password)
    codes.make_admin(asked_user)
    codes.set_up_codes(asked, password)
    bare, bare_user = new_person("bare-admin", new_password())
    codes.make_admin(bare_user)

    require_code_of_admins(False)
    try:
        # The next start finds the reset as it should be, and does not call it changed by hand.
        assert run_start_script("apply-password-reset.sh") == "turned on"
        reset_by_link(leftover)
        reset_by_link(bare)
    finally:
        require_code_of_admins(True)

    assert len(before) == 1 and credentials(user, "otp") == before, "the code setup changed"
    roles = [role["name"] for role in admin(f"/lms/users/{user}/role-mappings/realm")]
    assert "lms-admin" in roles, "the role was taken away"
    assert run_start_script("apply-password-reset.sh") == "turned on"
    codes.require_code_page(open_mailed_link(asked).page)


if __name__ == "__main__":
    run("no one-time code", [nobody_is_asked])
