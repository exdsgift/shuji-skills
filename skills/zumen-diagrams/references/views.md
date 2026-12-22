# Which views, and how to keep each one readable

Read this when you choose the views for a request, write a view, shape one from the user's words, answer a question
that cuts across the levels (a lens), or fix a view the check or your eye finds crowded. The syntax is in [likec4.md](likec4.md).

## The standard set

With no focus named, make a context view and a container view; add a deployment view when the project has
infrastructure files (compose, Kubernetes, Terraform) or the user asks for one. Write into the model what those views
need and no more: no components until a focus asks for them.

## Per C4 level

| View | Write it as | Include | Keep it to |
| --- | --- | --- | --- |
| System context | `view context { }` | the system, the people who use it, the systems it talks to; no containers | about 10 elements |
| Container | `view containers of <system> { include * }` | the system's containers, stores and queues, and the people and external systems they talk to | about 12 to 15 elements |
| Component | `view <id> of <system>.<container> { }` | the components of one container, and only the neighbours they talk to | about 12 elements |
| Dynamic | `dynamic view <id> { }` | one flow, one question: a request, a job, a login | about 8 actors and 15 steps |
| Deployment | `deployment view <id> { include <env>, <env>.** }` | one environment, its nodes, the containers deployed on them | about 15 elements |

These limits are where a picture starts to crowd, not hard stops; a view past them is a candidate for a split (below).

Titles: a scoped view's header puts the title of the element it is `of` in front of the view's title, unless the
title starts with it already. A container view titled `Containers` reads "Web Shop: Containers"; a component view of
the API titled `the retry loop` reads "API: the retry loop". An unscoped view (context, dynamic, deployment) shows its
title as written, so write `Web Shop: system context`, `Web Shop: checkout`, `Web Shop: production`. A focused view's
title names the focus.

## A focus

When the user names a focus ("concentrate on how a request is retried", "the agent loop"):

1. Find the container that holds it. Deepen the model only there: add the components the focus touches and the
   relations among them, each from a file you read. Leave every other container as it is.
2. Make a component view scoped to that container, titled after the focus, that keeps only what the focus touches:
   `include` the components of the focus and the neighbours they call, or `include *` then `exclude` the rest.
3. Make a dynamic view of the focus's behaviour, with its loops, branches and optional steps.
4. Keep the context view for orientation unless the user says otherwise.

| The focus | Views |
| --- | --- |
| a part of one container (a loop, a pipeline, a module) | a scoped component view, and a dynamic view of what it does |
| a flow across containers (a login, an order, a retry) | a dynamic view over the containers; a component view only if the flow lives inside one container |
| a dependency ("what talks to the database") | a container view with `include * -> <system>.db`, or `<system>.db -> *` |
| where things run | a deployment view per environment |

A sequence or a diagram, for a dynamic view: draw it as a sequence (`variant sequence`) when the order of the steps is
the point, as in a protocol, a retry or a request that calls several services in turn; draw it as a diagram when the
paths are the point, as in which parts take part and how a request fans out.

## Shaping a view in words

The user's wording becomes a few lines of the view, never an edit of the `.drawio`:

| The user says | In the view |
| --- | --- |
| "hide the external systems" | `exclude * where kind is externalSystem` |
| "without the people" | `exclude * where kind is person` |
| "only what talks to the database" | `include * -> shop.db` (and `include shop.db -> *` for what it calls) |
| "left to right" | `autoLayout LeftRight` |
| "people on top, stores at the bottom" | `rank source { ... }`, `rank sink { ... }` |
| "make the queue stand out" | `style shop.jobs { color amber }` |
| "show the async calls" | `style { line dashed }` on those relations, in the model |
| "box the public parts", "by team", "by layer" | `group 'Public' { include ... }` round those elements ([likec4.md](likec4.md#groups)) |

## Lenses

A lens is a view that answers one question across the C4 levels instead of showing one level: who owns what, what is
exposed, where a datum goes. It is made of a few lines of the model (tags, a relation's `line`) and a view that picks
by them. Make it beside the standard set, not in place of it, and title it after its question. A lens that does not
draw the system's box (groups, or only some containers) shows its title as written, so name the system in it: "Web
Shop: who owns what".

Tags are declared once in the specification, in `kinds.c4` beside `spec.c4` (create it if the model has none), and
written as the first line of an element's or a relation's body:

```likec4
specification {
  tag team-payments
  tag pii
}
```

```likec4
    api = container 'API' {
      #team-payments
      technology 'Node.js'
    }
  shop.api -> shop.db 'Stores the address' { #pii; technology 'SQL over TLS' }
```

A tag changes nothing in the picture by itself: views select by it, and the legend never shows it.

| Lens, and the question | In the model | In the view |
| --- | --- | --- |
| Ownership: "who owns what" | a tag per team on each element it owns, `#team-payments` | groups per team in one view, `group 'Payments team' { include shop.api, shop.worker }`; or a view per team, `include * where tag is #team-payments` |
| Trust and exposure: "what is exposed, where data crosses a boundary" | the protocol and the auth in the technology of each relation that crosses a zone, `{ technology 'HTTPS, OAuth' }` | a group per zone, `group 'Internet' { include shop.webapp }`, `group 'Private network' { include shop.api, shop.db }`; a real network boundary in a deployment view is a dashed `node` (`style { border dashed }`) |
| Data flow: "where does a customer's personal data go" | `#pii` on each relation that carries the datum | a dynamic view (`variant diagram`) that follows the datum step by step; or `include * -> * where tag is #pii`, which keeps those relations and their ends |
| Sync and async: "what is asynchronous" | `style { line dashed }` on each async relation, and `#async` to select them | `include -> shop.jobs ->` (everything into and out of the queue), or `include * -> * where tag is #async` |
| Change impact: "what breaks if the database goes down" | nothing | `include shop.db, * -> shop.db, shop.db -> *`, then the callers of those callers: `include * -> shop.api` |
| Criticality, cost, anything else the user names | a tag on the elements that matter, `#critical` | `style element.tag = #critical { color red }` over the usual includes; `include * where tag is #critical` for only those |

Predicates join with `and`, `or`, `not` and parentheses:
`include * where tag is #team-payments or (tag is #team-platform and kind is database)`. `style * where ...` is not
LikeC4: a style rule picks by tag with `style element.tag = #name { }`.

Groups put the answer on one page; a view per value (a view per team) keeps each page small. Pick groups up to three
or four values, a view per value past that. A tag that applies to most elements tells nothing: tag the exceptions.

## Layout knobs

When the check reports a problem or the picture looks tangled, change the model, then run again:

- **Direction.** `autoLayout LeftRight` for a chain read left to right or a view with many elements in one rank;
  `TopBottom` for a short, deep hierarchy.
- **Ranks.** `rank source` for people, `rank sink` for stores and queues, `rank same` for two elements that belong
  side by side.
- **Spacing.** `autoLayout TopBottom 120 90` gives labels more room between ranks (the first number) and between boxes
  of one rank (the second). Raise it when a label "has no straight stretch long enough" or sits within 12 px of a
  line.
- **Fewer relations.** One broader relation instead of three narrow ones between the same boxes; leave out a relation
  the view's question does not need with `exclude a -> b`.
- **Fewer elements.** `exclude` what the question does not need.

## When to split or turn a view

- **Too wide.** When every external system lands in one far row and the arrows to it run across the page (a page more
  than about twice as wide as it is tall, or arrows over 1000 px long), turn the view with `autoLayout LeftRight`, or
  split it: leave the full set of external systems to the context view, and make one container view per group of
  containers, each with only the externals that group calls.
- **Still unclean after three rounds.** A view whose check is not clean after three rounds of model fixes is too busy
  for one picture. Split it: a container view per group of containers (`include` a group and its neighbours), or a
  scoped view per focus. Title each part after what it shows.
- **Past the element limits** above, split before the first run.

When the user wants a busy view whole after all, deliver it with each remaining problem named in the reply.
