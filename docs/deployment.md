# Deployment

How PastPitch runs in production and how to operate it. Everything below was
done and checked on 17/10/2026; the plan it follows is the deployment plan
PDF, with the amendments noted here. Dates are DD/MM/YYYY.

## Shape

```
Users --HTTPS--> Cloudflare (DNS, TLS, redirect, rate limit)
                     |  Cloudflare Tunnel (outbound only from the server)
                     v
        EC2 t4g.small, eu-central-1, no inbound port, no key pair
        +-- cloudflared
        +-- web app     (compose network only; the tunnel points at web:8080)
        +-- admin app   (published on the host's 127.0.0.1:8081; reached by SSM)
                     |
        RDS PostgreSQL 18, db.t4g.micro, private subnets
        SES: password reset email   SSM: shell, port forwards, deploys
        S3: deploy files per build  ECR: images per build  CloudWatch: logs, alarms
```

Everything AWS is in the account's eu-central-1 region and was created from
the CloudFormation templates in `deploy/aws/`. Nothing was made by hand in the
console except the account, the Identity Center user and the budget.

## Access

- **AWS**: sign in through IAM Identity Center with the `pastpitch` CLI
  profile (`aws sso login --profile pastpitch`). The `PastPitchDeploy`
  permission set is PowerUserAccess plus IAM rights on `boh-*` roles. Root
  has MFA and no keys.
- **The server**: SSM only. A shell is `aws ssm start-session --target
  <instance>`; the SSM agent runs as root for commands sent with
  `send-command`. There is no SSH.
- **The admin pages**: an SSM port forward to the instance's port 8081, then
  `http://localhost:<local port>` in the browser:

  ```
  aws ssm start-session --profile pastpitch --target <instance> \
    --document-name AWS-StartPortForwardingSession \
    --parameters '{"portNumber":["8081"],"localPortNumber":["8888"]}'
  ```

  `scripts/admin-tunnel.sh` runs this for you: it signs in when the SSO
  token has expired and reads the instance id from the `boh-server` stack.
  The session ends after 20 idle minutes. Sign in with a site account that
  holds the admin flag (see "Admin flag").
- **The database**: never from outside the VPC. For `psql`, forward through
  the instance to the RDS endpoint:

  ```
  aws ssm start-session --profile pastpitch --target <instance> \
    --document-name AWS-StartPortForwardingSessionToRemoteHost \
    --parameters '{"host":["<rds endpoint>"],"portNumber":["5432"],"localPortNumber":["15432"]}'
  psql "host=127.0.0.1 port=15432 user=boh dbname=boh sslmode=require"
  ```

  The app user's password is the `BOH_DB_PASSWORD` parameter. The master
  user `boh_master` has its password in Secrets Manager (stack output
  `boh-db-master-secret`) and is for emergencies only.
- **Cloudflare**: an API token scoped to the pastpitch.com zone, kept in
  `~/.config/pastpitch/cloudflare.env`, never in the repository.
- **GitHub**: the `boh-deploy` role trusts the repository's `main` branch
  through OIDC. No AWS key exists in GitHub.

Closing a port forward: end the `aws` process and the
`session-manager-plugin` it started; killing only the first leaves the local
port listening.

## The stacks

Create or update with `aws cloudformation deploy --profile pastpitch
--stack-name <name> --template-file deploy/aws/<file>` plus the flags below.
Updating with an unchanged template changes nothing.

| Stack | Template | Holds | Flags |
| --- | --- | --- | --- |
| boh-network | network.yml | VPC 10.20.0.0/16, 2 public and 2 private subnets, internet gateway, S3 endpoint, security groups `boh-app` (no inbound) and `boh-db` (5432 from boh-app) | |
| boh-registry | registry.yml | ECR `boh-backend` and `boh-admin` (immutable tags, last 15 builds), bucket `boh-deploy-<account>`, log group `/boh/prod` (30 days) | |
| boh-database | database.yml | RDS `boh`, single-AZ, encrypted, 14-day backups, deletion protection | |
| boh-roles | roles.yml | GitHub OIDC provider, `boh-ec2` instance role, `boh-deploy` role | `--capabilities CAPABILITY_NAMED_IAM --parameter-overrides GitHubRepository=<immutable subject>` |
| boh-server | server.yml | the instance, pinned image, user data, recovery alarm | |
| boh-operations | operations.yml | SNS topic `boh-alerts`, alarms, weekly patch window | `--parameter-overrides AlertEmail=<address>` |

Two things learned the hard way:

- **GitHub's immutable subject.** The repository's OIDC tokens name the owner
  and repository by id: `repo:<owner>@<id>/<repo>@<id>:ref:refs/heads/main`.
  Look it up with `gh api repos/<owner>/<repo>/actions/oidc/customization/sub`
  and pass it as `GitHubRepository` on every `boh-roles` deploy, or the stack
  falls back to the plain name and the pipeline cannot assume the role.
- **The parameter path.** Reading `/boh/prod/*` by path needs the path itself
  (`parameter/boh/prod`) in the IAM resource list as well as `parameter/boh/prod/*`.

The server stack pins the Amazon Linux image id. Moving to a newer image is a
deliberate edit that replaces the instance; the template header says how.

## Settings

Everything the apps need is in Parameter Store under `/boh/prod/`:

| Name | Kind | Meaning |
| --- | --- | --- |
| BOH_DB_URL | String | `jdbc:postgresql://<rds endpoint>:5432/boh?sslmode=require` |
| BOH_DB_PASSWORD | SecureString | the `boh` database user's password |
| TUNNEL_TOKEN | SecureString | the Cloudflare tunnel's token |
| BOH_APP_URL | String | `https://pastpitch.com`, used in email links |
| BOH_MAIL_PROVIDER | String | `ses`; `none` sends nothing |
| BOH_MAIL_FROM | String | `PastPitch <no-reply@pastpitch.com>` |
| BOH_MAIL_NOTIFY | String | the address told of every new account; leave unset for none |
| BOH_BILLING_RETURN_URL | String | `https://pastpitch.com/plans?checkout=done` |
| BOH_FEED_ENABLED | String | `true`: the daily import at 07:00 UK time |
| BOH_BILLING_FREE_COMPETITIONS | String | not set: every competition is free until payments go live, then `EPL` |
| BOH_BILLING_PROVIDER, BOH_LEMONSQUEEZY_* | | not set until payments go live |

Secrets are entered through the console or from a file with
`--cli-input-json`, never on a command line. A changed parameter takes effect
on the next deploy (see below); the containers read them at start.

## Deploying

A push to `main` runs `.github/workflows/deploy.yml`: the whole test suite,
both arm64 images pushed to ECR tagged with the commit sha, `deploy/`
uploaded to `s3://boh-deploy-<account>/<sha>/`, then `deploy.sh <sha>` run
on the instance through SSM Run Command. The job waits for the server and
fails if a container does not become healthy. A deploy restarts the web
container, so the site is down for 20 to 40 seconds; push at quiet times.

On the server, `deploy.sh` writes `/opt/boh/boh.env` from Parameter Store
(root only), logs in to ECR, pulls the images and runs `docker compose up -d
--wait` on `/opt/boh/compose.prod.yml`. Each build's files stay in
`/opt/boh/releases/<sha>/`.

- **Rollback**: run the workflow by hand (Actions, Deploy, Run workflow) with
  the sha of an earlier build. Nothing is rebuilt.
- **A parameter change without a new build**: run the current release's
  script on the instance, which rereads Parameter Store:

  ```
  aws ssm send-command --profile pastpitch --instance-ids <instance> \
    --document-name AWS-RunShellScript \
    --parameters 'commands=["bash /opt/boh/releases/<sha>/deploy.sh <sha>"]'
  ```

- **Status on the server**: `docker compose -p boh -f /opt/boh/compose.prod.yml
  --env-file /opt/boh/boh.env ps`.

GitHub repository variables: `AWS_REGION`, `AWS_DEPLOY_ROLE_ARN`,
`DEPLOY_BUCKET`, `INSTANCE_ID`.

## Data

- **Daily feed**: the admin app imports the current season for every league
  at 07:00 UK time and at start-up when `BOH_FEED_ENABLED=true`. Runs show in
  the admin pages' job history and in the `admin` log stream.
- **Past seasons in bulk**: `deploy/load-history.sh <first year> <last year>`
  on the instance downloads each league's files from the provider into
  `/opt/boh/seasons` and loads them as one job through the admin image. It
  refuses the current season, which the feed owns. Seasons before 2005/06
  load but carry no market-average prices. Run it through `send-command` with
  a long `executionTimeout`, or from an SSM shell.
- **Single files**: upload from the admin pages, up to 20 at a time.
- **The web app** notices new data within a minute.

## Admin flag

On the instance, as root, after at least one deploy:

```
bash /opt/boh/releases/<sha>/admin-role.sh grant <email>
```

The account must already exist on the site. `revoke` takes it away. The line
"GRANTED admin to" lands in the `admin` log stream.

## Email

SES in eu-central-1 sends as pastpitch.com: the domain identity is verified
through three DKIM CNAME records in Cloudflare, DNS only, and the account has
production access. SPF names both Cloudflare's mail routing and Amazon;
DMARC is `p=none` with reports to support@pastpitch.com. Incoming mail to
support@pastpitch.com is forwarded by Cloudflare Email Routing.

## Cloudflare

Zone pastpitch.com on the free plan: a proxied CNAME from the apex to the
tunnel `boh-prod`, a proxied `www` record with a redirect rule to the apex,
Always Use HTTPS, minimum TLS 1.2, Cloudflare's own HSTS off (the app sends
the header), Rocket Loader and Email Obfuscation off (they inject scripts
the CSP blocks), and one rate-limiting rule: 10 POSTs per 10 seconds per
address across the four sign-in, registration and reset endpoints, then a
10-second block. Bot Fight Mode stays off so the payment webhook is never
challenged. Web Analytics must stay off for the same CSP reason.

The tunnel's routing lives at Cloudflare: pastpitch.com to `http://web:8080`,
anything else 404. The admin app is not routed.

## Operations

- **Logs**: CloudWatch group `/boh/prod`, streams `web`, `admin`,
  `cloudflared`, 30 days. `aws logs tail /boh/prod --follow --profile pastpitch`.
- **Alarms** (topic `boh-alerts`, email): database CPU above 80% for 15
  minutes, database free storage under 2 GB, the server's instance status
  check (which also reboots it). The system status check recovers the
  instance onto new hardware; that alarm is in the server stack.
- **Patching**: SSM maintenance window `boh-weekly-patching`, Sundays 04:00
  UTC, installs the Amazon Linux baseline and reboots if needed. RDS applies
  minor versions on Sundays 02:30 UTC.
- **Backups**: RDS keeps 14 days of automated backups, taken 01:00 UTC. A
  restore drill is: `aws rds restore-db-instance-from-db-snapshot` to a
  temporary instance in the `boh-private` subnet group with the `boh-db`
  security group, port forward to it, count rows, then
  `delete-db-instance --skip-final-snapshot`. The first drill on 17/10/2026
  restored the instance but the snapshot predated the app database; repeat
  it with a snapshot from after that date.
- **Uptime**: an external check on `https://pastpitch.com/actuator/health`
  is still to be set up (see docs/remaining.md).
- **Cost**: about USD 33 a month at on-demand prices. A budget of USD 40 alerts
  at 80% and 100%.

## Containers

The web container obtains the instance role's credentials and the region
through the metadata service; the instance allows two hops for that, which
Docker's bridge needs. The admin container listens on all its interfaces
because its default of 127.0.0.1 is unreachable from the host; the host
publishes it on 127.0.0.1 only. Both run read-only with a writable `/tmp`,
all capabilities dropped and fixed heaps (640 MB web, 320 MB admin) inside
1 GB and 512 MB limits, on a host with 2 GB and a 1 GB swap file.

## Shut down

Production was shut down on 08/11/2026 to stop the hosting bill. What was
done, in order:

1. Deletion protection turned off on the `boh` database.
2. The `boh-operations` stack deleted (alarms, alert topic, patch window).
   It must go first: it imports the server stack's instance id, and a
   server delete issued while it exists is cancelled.
3. Every image deleted from the `boh-backend` and `boh-admin` repositories.
   Each tagged multi-arch image hides untagged platform images, so the
   delete had to run again until the listing was empty.
4. The `boh` database deleted with the final snapshot `boh-final-2026-11-08`
   (20 GB, the only copy of the accounts, strategies and loaded seasons).
   Deleting the instance also removed its automated backups and the
   RDS-managed master secret.
5. Termination protection turned off on the instance (the server template
   sets it), then the `boh-server` stack deleted, which terminated the
   instance and its 30 GB root volume.
6. The `boh-database` stack deleted.

The snapshot was deleted on 02/12/2026, when the project was frozen, so the
production accounts, strategies and loaded seasons no longer exist anywhere.

What remains, and costs nothing: the `boh-network`, `boh-roles` and
`boh-registry` stacks (VPC, IAM roles, the OIDC provider, two empty
repositories, the deploy bucket and the `/boh/prod` log group, which empties
itself after 30 days), the Parameter Store values under `/boh/prod/`, the SES
identity and the budget. Cloudflare and the domain are untouched; the site
answers with a Cloudflare tunnel error until a server runs cloudflared again.

A push to `main` still runs the deploy workflow, which fails at the SSM step
because the instance is gone. Disable the workflow in GitHub, or ignore the
failures, until the site comes back.

To bring it back: deploy `boh-database` as a new, empty database. The `boh`
role and its password went with the snapshot, so create the role again with
the password the Parameter Store values under `/boh/prod/` expect; this
runbook does not record how the role was first created. Then deploy `boh-server` and `boh-operations`, push to `main` or run
`deploy.sh` through SSM, and check `https://pastpitch.com/actuator/health`.
Liquibase creates the schema on first start; the seasons are loaded again
through the admin app, and accounts start from none.

The November 2026 invoice (USD 10.22) was the last week of production plus
two charges that outlived it: the final snapshot and the customer managed
KMS key that IAM Identity Center was set up with, which is billed per region
(eu-central-1 and a replica in us-west-2). Both were scheduled for deletion
on 02/12/2026: the replica goes on 01/01/2027, and the eu-central-1 primary
starts its own 30 days once the replica is gone. Identity Center was not
switched to an AWS owned key first, so SSO sign-in to the account no longer
works and the root user is the way in. To get SSO back before the key is
gone, cancel the deletion, enable the key and switch Identity Center's
encryption to the AWS owned key.
