# Mapping a codebase before the model

Read this when the request covers a whole codebase, or a repository with no LikeC4 model ("C4 of this repo", "the
architecture of my project"). A model written from a map keeps every element traceable to a file, and the next edit
starts from the map instead of a new reading of the code.

## Where to look

Start from what deploys, not from the source tree: a deployable unit shows itself in the files that build, start or
ship it.

| Look in | For |
| --- | --- |
| `docker-compose*.yml`, `compose*.yaml` | one service per container or store; `image:` names the store or broker (`postgres`, `mysql`, `mongo`, `redis`, `rabbitmq`, `kafka`, `minio`); `depends_on` and `environment` hint at relations |
| `Dockerfile`, `*.Dockerfile` | one image per container; its `CMD` or `ENTRYPOINT` says what runs |
| Kubernetes manifests, Helm charts (`Deployment`, `StatefulSet`, `CronJob`, `Job`, `Service`, `Ingress`, `values.yaml`) | containers, scheduled jobs, stores run in the cluster, what is exposed; the deployment view's nodes |
| Terraform, Pulumi, CloudFormation, `serverless.yml` | managed stores and queues (`aws_db_instance`, `aws_sqs_queue`, `google_pubsub_topic`, `azurerm_storage_account`), functions, the cloud provider |
| `Procfile`, `fly.toml`, `app.yaml`, `vercel.json`, `netlify.toml`, CI deploy jobs | what is deployed and where |
| Node: `package.json` (`workspaces`, `bin`, `main`, `start` script), `next.config.*`, `vite.config.*` | apps, servers, workers, single-page apps |
| Python: `pyproject.toml` (`[project.scripts]`), `manage.py`, `uvicorn` or `gunicorn` commands, `celery` apps | servers, CLIs, workers |
| Go: `cmd/*/main.go`, `go.mod` | one binary per `cmd/` folder |
| Java and Kotlin: `pom.xml` modules, `build.gradle` with `application` or Spring Boot | services |
| .NET: `*.csproj` with `Sdk.Web` or `OutputType Exe`, `Program.cs` | services and workers |
| Rust: `Cargo.toml` `[[bin]]` and workspace members | binaries |
| Ruby: `config.ru`, `Gemfile` (`rails`, `sidekiq`) | apps and workers |
| `.env.example`, settings files, environment variables (`DATABASE_URL`, `REDIS_URL`, `*_API_KEY`, `SMTP_HOST`) | stores, queues and external services, and which container uses each |
| client libraries in the manifests (`stripe`, `@sendgrid/mail`, `boto3`, `openai`, `@aws-sdk/client-s3`) | external services and which container calls them |
| routes, auth roles, admin pages, the README, scheduled triggers | the people and systems that use it |

## What each element is

- **A container** runs as its own process or deploys on its own: it has its own image, compose service, Kubernetes
  workload, function or start command. A single-page app served to a browser, a mobile app and a CLI the user runs are
  containers too. An entry point that runs inside another process (a second server started by the same binary) is
  part of that container, unless it runs or deploys separately.
- **A database** is a container that holds data: a relational or document database, a cache, a blob store or bucket,
  a search index, a file share. Redis used as a cache is a database.
- **A queue** is a broker, topic or stream that carries messages between containers. Redis used for jobs is a queue.
- **An external system** is reached over the network and owned by someone else: a payment provider, an email service,
  a model provider, an identity provider, another team's system. Draw it once, however many endpoints of it are
  called.
- **A person** is a role that uses the system (customer, operator, administrator), not a named individual.
- **A library stays out**: a package, an SDK, a framework or an internal module is linked into a container, not
  drawn. A library pinned in a backend's manifest is part of the backend. Modules become components only when a focus
  needs them.

## `map.md`

Write it in the draft folder, beside `model/`, before any `.c4` file. Group the entries by C4 kind, one line each:
the id, the title, the technology in brackets, what it does, then the file that shows it. The id is the element's own
id in the model, the last segment of its path (`webapp` for `shop.webapp`). Mark an entry you could not confirm in a
file as assumed: raise it at the checkpoint, and put it into the model only once the user confirms it. With nobody
to ask, leave it out of the model and name it in the reply.

```markdown
# Map: Web Shop

## People
- customer: Customer. Buys goods in the browser. `web/src/routes/checkout.tsx`

## Software system
- shop: Web Shop. Lets customers browse, order and pay. `README.md`

## Containers
- webapp: Web App [React]. Shows the catalogue and the basket. `web/package.json`
- api: API [Node.js]. Handles orders, stock and accounts. `services/api/Dockerfile`
- worker: Worker [Node.js]. Sends receipts in the background. `docker-compose.yml` (service `worker`)

## Databases
- db: Shop Database [PostgreSQL]. Orders, products, accounts. `docker-compose.yml` (image `postgres:16`)

## Queues
- jobs: Job Queue [Redis]. Background jobs. `services/api/src/queue.ts`

## External systems
- payments: Payment Provider. Takes card payments. `services/api/package.json` (`stripe`), `STRIPE_API_KEY`
- mailer: Email Service. Delivers receipts by email. `services/worker/src/mail.ts`, `SMTP_HOST`

## Relations
- customer -> webapp: browses and orders [HTTPS]. `web/src/main.tsx`
- api -> db: reads and writes [SQL]. `services/api/src/db.ts`
- api -> payments: charges cards [HTTPS]. `services/api/src/pay.ts`
- worker -> mailer: sends receipts [SMTP]. `services/worker/src/mail.ts`
- worker -> jobs: takes jobs [Redis] (assumed: no consumer found)

## Left out
- `packages/ui`: a component library inside the web app.
```

Write the model from the map: every element and relation of the model is a confirmed line of it, with the same id,
and a line the views do not need stays out of the model.

## Large repositories

When you can run subagents and the repository has several top-level areas (services, apps, infrastructure), give each
area to one subagent. Brief each with: the area's folder, the "Where to look" and "What each element is" sections
above, the `map.md` line format, and the instruction to return entries only, each with its file, plus the relations
that leave the area as `<id> -> ?: <what it calls>`. You merge the entries, settle duplicate and clashing ids, resolve
the relations that cross areas, and write `map.md`. Without subagents, read the areas one after another and keep the
same format.

## The checkpoint

For a whole codebase, show the summary and wait for a yes or corrections before writing the model. Keep it short
enough to read in a minute:

```markdown
**Map of Web Shop** (full map in `<draft folder>/map.md`)

- Containers: Web App (React), API (Node.js), Worker (Node.js)
- Stores and queues: Shop Database (PostgreSQL), Job Queue (Redis)
- External systems: Payment Provider, Email Service
- People: Customer
- Left out: the shared UI library, the admin scripts in `tools/`
- Assumed: the worker takes jobs from the queue (no consumer found)

**Views I will make**
1. System context: the shop, its customers and the two external services. Leaves out every container.
2. Containers: the three containers, the database and the queue, with what each calls. Leaves out the libraries.

Shall I go on, or change something first?
```

A request whose intent and scope are already clear (one named container, a stated focus on a model that exists)
needs no checkpoint.

## Keeping the map

`map.md` is saved with the diagram. On a later edit of a saved diagram, read its `map.md` first, update the lines the
change touched, and keep the model and the map in step.
