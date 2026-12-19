# Mapping a codebase before drawing

Read this when the request covers a whole codebase or repository ("a diagram of this whole repo", "the architecture of
my project"). A diagram drawn from a map keeps every card traceable to a file, and the next edit starts from the map
instead of a new reading of the code.

## What the map holds

Each entry is one line with the file that shows it.

- **Parts that run**, with their technology: services, apps, workers, jobs, functions. Evidence: manifests,
  Dockerfiles, compose files, Kubernetes or Terraform files, entry points.
- **Data stores and queues.** Evidence: connection settings, migrations, schemas, queue clients.
- **External services.** Evidence: configuration, environment variables, client libraries.
- **People and systems that use it.** Evidence: routes, documentation, scheduled triggers, callers named in the code.
- **Flows between them**: who calls, reads, writes or publishes to what, and in which direction.

Libraries and internal modules stay out unless the diagram needs them. Mark an entry you could not confirm in a file as
assumed, so a reader can tell it from a fact.

## `map.md`

Write it in the draft folder, next to the Mermaid source. Group the entries under a heading per kind (parts that run, data
stores, queues, external services, users, flows), one line each:

```markdown
## Parts that run
- api (Node, Express): serves the web app and the mobile app. `services/api/src/server.ts`
```

Draw from the map: every card and every arrow in the diagram is an entry in it, and an entry the question does not
need stays out of the diagram. When one map gives several pictures, each takes its own question and its own subset;
the map goes in the first diagram's folder, and the others name it.

## Large repositories

When you can run subagents and the repository has many top-level areas, give each area to one subagent. Each reads its
area and returns entries in the format above, with their files. You merge them, settle duplicates and write the flows
that cross areas. Without subagents, read the areas one after another and keep to the same format.

## The summary

For the check-in, show: the parts, stores and external services in a line or two each, the flows that matter, what the
map leaves out, and the diagrams you will draw with the question each answers. Keep it short enough to read in a
minute. Then wait.

## Keeping the map

`map.md` is saved with the diagram by `scripts/save.mjs`. On a later edit of a saved diagram, read its `map.md`
first, update the entries the change touched, and save it with the diagram.
