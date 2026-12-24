"""Exercise the settings resource in the disposable email-code test realm only."""

import json
import secrets
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from keycloak_sign_in import KC, KeycloakAdmin, access_token

REALM = KC + "/realms/lms"
METHODS = ("password", "emailCode", "google", "sso")


def request(token=None, changes=None, expected=200):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    query = Request(
        REALM + "/lms-sign-in-settings",
        data=json.dumps(changes).encode() if changes is not None else None,
        headers=headers,
        method="GET" if changes is None else "PATCH",
    )
    try:
        with urlopen(query, timeout=10) as response:
            assert response.status == expected
            return json.load(response)
    except HTTPError as error:
        assert error.code == expected, error.code
        return None


def client(admin, name):
    secret = secrets.token_urlsafe(32)
    admin("/lms/clients", {
        "clientId": name, "secret": secret, "serviceAccountsEnabled": True,
        "publicClient": False, "standardFlowEnabled": False, "protocol": "openid-connect",
    })
    return access_token(REALM + "/protocol/openid-connect", client_id=name,
                        client_secret=secret, grant_type="client_credentials")


def check(token):
    state = request(token)
    assert all(state["available"].values()) and len(state["available"]) == 3
    for mask in range(16):
        change = {key: bool(mask & (1 << i)) for i, key in enumerate(METHODS)}
        change.update(version=state["version"], adminMfa=False)
        if not mask:
            request(token, change, 409)
            continue
        state = request(token, change)
        assert state["version"] == change["version"] + 1
        assert all(state[key] == change[key] for key in METHODS)
        assert request(token) == state
        request(token, change, 409)
    request(token, {}, 400)
    change["version"] = state["version"]
    request(token, dict(change, password=False, adminMfa=True), 409)

    def save(_):
        try:
            request(token, change)
            return True
        except AssertionError as error:
            if error.args != (409,):
                raise
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(save, range(2))) == 1
    assert request(token)["version"] == state["version"] + 1


if __name__ == "__main__":
    assert KC in ("http://localhost:8080", "http://127.0.0.1:8080")
    admin = KeycloakAdmin().request
    admin("/lms/identity-provider/instances", {
        "alias": "company", "providerId": "oidc", "enabled": False,
        "config": {"clientId": "test", "authorizationUrl": KC + "/auth", "tokenUrl": KC + "/token"},
    })
    request(expected=403)
    request(client(admin, "wrong-client"), expected=403)
    check(client(admin, "policy-test"))
    print("Sign-in settings passed all combinations, access and conflict checks")
