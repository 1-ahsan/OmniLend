# OmniLend local demo

Use a checkout containing this file and the root `compose.yaml`. Run commands **from the repository root**. Docker with the Compose v2 plugin or newer is required. Use Linux containers. The first build needs access to the image and npm registries. No host Node, PostgreSQL, SQL dump, existing .env or production credentials are needed.

## Start

```sh
docker compose up -d --build --wait
```

Wait for five healthy services. The migrate and seed containers should exit with code 0. Docker creates project-scoped data and key volumes. This stack uses the project name `omnilend_demo` by default. Avoid unrelated projects with the same name. Keep the existing services/api Compose project separate.

| Application | Local URL |
|---|---|
| Super Admin | http://localhost:4271 |
| Manager and Operator IMS | http://localhost:4272 |
| API health | http://localhost:4270/health |
| Owner mobile development server | http://localhost:8081/status |

This is a **fictional demo only**. Passwords are public. Keep it off the internet. Use separate browser profiles for simultaneous staff sessions.

## Accounts and walkthrough

All six accounts use the demo password **Fable!Demo4270**. Never reuse it elsewhere.

| Login | Application | Scope |
|---|---|---|
| admin@omnilend.test | Super Admin | Platform |
| owner@omnilend.test | Owner Portal | Fable Home Appliances |
| manager@omnilend.test | IMS | Lahore |
| operator@omnilend.test | IMS | Lahore |
| manager2@omnilend.test | IMS | Rawalpindi |
| operator2@omnilend.test | IMS | Rawalpindi |

1. Open Tenants as Admin. In Owner, inspect Home and More → Organization Policies → Automatic Bonuses. Sales referrals earn 5% and recovery earns 100 per confirmed payment. Recovery Agents Hadi Raza and Ayla Khan are assignable employees without logins.
2. In IMS, open Sales, Payments and Cash handovers. Each branch starts with one 60,000 sale, a 12,000 upfront payment, an 8,000 installment payment and 40,000 outstanding. The Operator holds 5,000 after handing over 15,000 to the Manager.
3. To demonstrate a new transaction, use Customers → Add Customer. Enter fictional buyer and guarantor details, save, then open Commercial terms. Use an available serialized unit, six months and 12,000 down. The price policy sets minimum markup at 10% cash or 20% installment, with at least 10% down. Allowed duration is 2–12 months.
4. As the same branch's Manager, review the saved quote, choose a Recovery Agent and optional referring employee, review participants and approve. As Operator, open the sale, record and confirm the upfront payment. Review the new schedule and receipt. Registration completes at approval.
5. Installments use real business dates. Fresh sales have no overdue rows. Salary settlement requires a closed month with salary history. Newly earned bonuses belong to the current period.

## Physical phone

Install an Expo Go version compatible with SDK 58. Connect the phone and Docker host to the same trusted Wi-Fi. Substitute the computer's actual LAN IPv4 address for 192.168.1.50 below. Use a firewall to allow only the trusted network. The following publishes API and Metro on all host interfaces. The web UIs remain on loopback.

```sh
LAN_HOST=192.168.1.50 API_BIND=0.0.0.0 METRO_BIND=0.0.0.0 docker compose up -d --build --wait
```

On the phone, check `http://192.168.1.50:4270/health`, then open `exp://192.168.1.50:8081` in Expo Go. Use the Owner account. Metro serves the mobile bundle, not a browser portal. If the IP changes, rerun with the new address and reload Expo. To return to loopback, rerun the default command without LAN overrides.

## Ports and validation

If normal ports are busy, leave existing services alone. In a dedicated POSIX shell run the following and retain the same exports for subsequent commands.

```sh
export COMPOSE_PROJECT_NAME=omnilend_rehearsal
export API_PORT=5270 ADMIN_PORT=5271 IMS_PORT=5272 METRO_PORT=8082
docker compose up -d --build --wait
```

Use localhost ports 5270 for API, 5271 for Admin, 5272 for IMS and 8082 for Metro. Phone access requires the LAN settings above, with 5270 and 8082 in the phone URLs. Use a unique project name for a separate data set. The web clients default to the host API port. `WEB_API_ORIGIN` takes an origin without a trailing slash or /api. `MOBILE_API_URL` takes the complete API base ending in /api. Browser CORS allows localhost and 127.0.0.1 only at the two selected web ports.

```sh
docker compose ps -a
docker compose logs --tail=15 migrate seed
curl -fsS "http://127.0.0.1:${API_PORT:-4270}/health"
curl -fsS "http://127.0.0.1:${METRO_PORT:-8081}/status"
docker compose exec -T db psql -U demo -d omnilend_demo -c 'SELECT count(*),max(name) FROM pgmigrations'
```

Expect API status ok, packager-status:running and 75 migration entries through 077_monthly_salary. PostgreSQL 17 listens only inside Compose at db:5432. Its Karachi session timezone keeps the migration ledger ordered across migrations 043–045. An isolated key volume preserves generated identity encryption, lookup and signing keys. Keep both volumes together.

The seed service requires `DEMO_SEED=fictional-only` and the dedicated demo database URL. It creates the organization, accounts, staff histories and catalog, then signs into an internal API to publish rules and run purchases, approvals, payments and handovers. A database lock serializes initialization. The platform admin is created last as the completion marker. Normal restarts do not recreate the data or undo your changes. An interrupted partial seed stops on a nonempty database. Inspect logs and use a fresh project or the reset procedure below.

The initial data contains two branches, six employees, two vendors, two products, 22 unused units, two customers, two guarantors, two sales, 12 installments, four payments, two confirmed handovers and six bonus entries. The Owner dashboard should show 80,000 outstanding, 10,000 with Operators and 30,000 with Managers before additional activity.

## Stop or reset

`docker compose down` stops the selected demo and preserves data. Restart with the original command and the same settings.

**Destructive reset — permanently deletes the selected demo's PostgreSQL data and encryption keys.** Only run this for disposable demo data. Verify the project name and containers first. The example explicitly targets the default project. For the alternate setup substitute `omnilend_rehearsal` in both commands. Never target the operational project.

```sh
docker compose -p omnilend_demo ps -a
docker compose -p omnilend_demo down --volumes
```

Restart with the matching startup command to reseed.
