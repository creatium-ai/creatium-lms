"""Changes REQUIRE_ADMIN_MFA on a running test Keycloak, as a restart with the other value would."""

import os
import subprocess

SCRIPTS = "/opt/keycloak/bin/"


def run_start_script(name, **settings):
    """Runs one of the start scripts again and gives its last line, which the start log shows."""
    env = {**os.environ, "KC_CLI_PASSWORD": os.environ["KEYCLOAK_ADMIN_PASSWORD"], **settings}
    names = [option for key in ("KC_CLI_PASSWORD", *settings) for option in ("-e", key)]
    command = ["docker", "exec", *names, os.environ["TEST_KEYCLOAK_CONTAINER"], "bash", SCRIPTS + name]
    done = subprocess.run(command, env=env, stdout=subprocess.PIPE, text=True, check=True, timeout=180)
    return done.stdout.strip().splitlines()[-1]


def require_code_of_admins(required):
    said = run_start_script(
        "apply-authenticator-step.sh", REQUIRE_ADMIN_MFA="true" if required else "false"
    )
    assert said == ("turned on" if required else "turned off"), said
