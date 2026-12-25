# Kubernetes

A Helm chart for the web app and the API. You bring the database, cache, storage and sign-in service.

**Status:** works. Our own staging runs on Kubernetes.

## Before you start

- Kubernetes 1.27 or later, Helm 3.16 or later, and `kubectl`
- PostgreSQL, and Valkey or Redis
- A private S3-compatible bucket, used by nothing else
- Keycloak 26.8.3 or later

## Steps

1. Create a namespace.

```bash
kubectl create namespace lms
```

2. In Keycloak, import `deploy/keycloak/lms-realm.json` once. Set the `lms-web` client's addresses to your web address. Nobody is asked for a code from an authenticator app. To require one, follow [Two-step sign-in](two-step.md#require-it-of-every-admin), which has one more step for the official Keycloak image.
3. Make a private folder outside the repo.

```bash
umask 077
mkdir -p "$HOME/.config/open-lms"
```

4. Save your connection settings there, in `api.env`.

```dotenv
DATABASE_URL=postgresql://lms:PASSWORD@your-database:5432/lms?sslmode=verify-full
REDIS_URL=rediss://default:PASSWORD@your-cache:6379
BOOTSTRAP_ADMIN_EMAIL=first-admin@example.org
S3_ACCESS_KEY_ID=REPLACE_WITH_ACCESS_KEY
S3_SECRET_ACCESS_KEY=REPLACE_WITH_SECRET_KEY
AWS_REGION=us-east-1
```

5. Store them as a secret.

```bash
kubectl -n lms create secret generic open-lms-secrets --from-env-file="$HOME/.config/open-lms/api.env"
```

6. Write `lms-values.yaml` in the same folder: your images, bucket, sign-in address and web address. Copy the example in `deploy/helm/README.md`.
7. Install the chart.

```bash
helm install open-lms deploy/helm/open-lms -n lms -f "$HOME/.config/open-lms/lms-values.yaml" --atomic --timeout 10m
```

8. Check that everything is running.

```bash
kubectl -n lms get pods,svc,ingress
```

9. Continue with [After the install](after-install.md).
