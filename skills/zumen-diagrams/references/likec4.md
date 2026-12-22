# The LikeC4 model

Read this before you write or edit a `.c4` file. It holds the subset of LikeC4 1.62.0 that the run draws, and the
mistakes that cost a round. LikeC4's own full reference ships in the install: after `--install`, it is in
`<install>/node_modules/likec4/skills/likec4-dsl/` (`<install>` is the folder `--install` prints). Reach for it only
for syntax this page does not cover, and keep to what the run draws.

## The model folder

```
model/
  spec.c4         the specification: copy it from the skill's assets/spec.c4, unchanged
  kinds.c4        your own kinds, colours and tags, only when the model needs one (see "Kinds of your own")
  model.c4        the elements and their relations
  views.c4        the views
  deployment.c4   the deployment environments and nodes, when there are any
```

LikeC4 reads every `.c4` file in the folder as one model, so the split is for people, not for the parser. Ids are
global across files.

## Elements

`assets/spec.c4` declares the C4 kinds the look knows: `person`, `softwareSystem`, `externalSystem`, `container`,
`database`, `queue`, `component`, and the deployment kinds `environment` and `node`. Use these kinds first; when none
fits, declare a kind of your own (below).

```likec4
model {
  customer = person 'Customer' {
    description 'Buys goods from the web shop.'
  }
  shop = softwareSystem 'Web Shop' {
    description 'Lets customers browse, order and pay.'
    webapp = container 'Web App' {
      technology 'React'
      description 'Shows the catalogue and the basket.'
      metadata { glyph 'app-window' }
    }
    api = container 'API' {
      technology 'Node.js'
      description 'Handles orders, stock and accounts.'
    }
    db = database 'Shop Database' {
      technology 'PostgreSQL'
      description 'Keeps orders, products and accounts.'
    }
    jobs = queue 'Job Queue' {
      technology 'Redis'
      description 'Holds the background jobs.'
    }
  }
  payments = externalSystem 'Payment Provider' {
    description 'Takes card payments.'
  }
}
```

- An id is lowercase letters, digits and underscores or dashes, short and stable: it is the key of the element's place
  in `layout.json`, so renaming an id moves the element as if it were new. Change the title instead.
- Nesting is ownership: containers sit inside their software system, components inside their container. A child is
  addressed by its path, `shop.api`.
- `technology` is one or two words. `description` is one plain sentence, 60 characters at most.
- `metadata { glyph '<name>' }` sets the card's glyph, a Lucide icon name (`app-window`, `cpu`, `globe`). Stored in the
  model, it survives every run. An unknown name stops the run and prints three close names.
- `icon aws:<name>`, `icon azure:<name>`, `icon gcp:<name>` or `icon tech:<name>` puts a provider's official icon on
  the tile. Write it only when the user names a provider; [look.md](look.md) says what it changes.

### Kinds of your own

Add a kind only for a thing C4 has no kind for and a reader should tell apart from a container at a glance: an ML
model, a serverless function, a data pipeline, a bucket, a team. Keep to a few (two or three per model), each one a
name a reader knows. Declare them in `kinds.c4` beside `spec.c4`; `spec.c4` itself stays unchanged.

```likec4
specification {
  color pink #FF2D55

  element mlModel {
    notation 'ML Model'
    metadata { glyph 'brain' }
    style { color green; size small; sizing fixed }
  }
  element pipeline {
    notation 'Data Pipeline'
    metadata { glyph 'workflow' }
    style { color pink; size small; sizing fixed }
  }
}
```

- `notation` is the name the card's type line (`[ML Model: PyTorch]`) and the legend show. Without it, the kind's id
  is title-cased (`mlModel` reads "Ml Model").
- `metadata { glyph '<name>' }` is the kind's default glyph, a Lucide name; an element's own `glyph` wins over it.
  Without one, the kind takes the container's `server`.
- `color` is the kind's tile and legend colour. LikeC4 knows `green`, `red`, `sky`, `amber`, `blue`, `indigo` and
  `gray`; `teal`, `purple`, `orange` and `pink` need a line of their own at the top of `kinds.c4`:
  `color teal #30B0C7`, `color purple #AF52DE`, `color orange #FF9500`, `color pink #FF2D55` (the hex only satisfies
  LikeC4: the picture takes its colours from the look). [look.md](look.md) lists the colours and what they say.
  Without a colour the kind takes the container's blue. Two kinds may share a colour; the legend names both.
- `size small; sizing fixed` keeps the kind's boxes at 240 x 135, as `spec.c4` does for its kinds. Always write it.
- Then use the kind like any other: `recommender = mlModel 'Recommender' { technology 'PyTorch' }`.

## Relations

```likec4
  customer -> shop.webapp 'Browses and orders' { technology 'HTTPS' }
  shop.webapp -> shop.api 'Calls' { technology 'JSON/HTTPS' }
  shop.api -> shop.db 'Reads and writes' { technology 'SQL' }
  shop.api -> shop.jobs 'Queues jobs' { technology 'Redis'; style { line dashed } }
```

- The label is a verb phrase from the source's side ("Reads and writes"), a few words.
- The technology goes in the body, `{ technology 'SQL' }`. A second quoted string after the label is the description,
  not the technology, and never reaches the picture.
- `style { line dashed }` or `{ line dotted }` in the body draws the line that way; [look.md](look.md) says when.
- Relations between children roll up: a context view shows `customer -> shop` from `customer -> shop.webapp`. Write
  relations at the deepest level you know, and a separate system-level relation only when it says something the
  children's do not.
- When several relations between the same two boxes roll up into one arrow, the arrow lists their labels (and "and N
  more" past 60 characters). Fewer, broader relations read better than many narrow ones.

## Views

```likec4
views {
  view context {
    title 'Web Shop: system context'
    include customer, shop, payments
    autoLayout TopBottom
  }
  view containers of shop {
    title 'Containers'
    include *
    autoLayout TopBottom
  }
}
```

- `view <id> { }` is unscoped: a system context or landscape. `view <id> of <element> { }` is scoped: `of` a software
  system gives a container view, `of` a container gives a component view. The scope decides the eyebrow.
- `title` is what the header shows. In a scoped view the title of the element the view is `of` is put in front of it
  ("Web Shop: Containers") unless the title starts with it already; in an unscoped one, write the system's name into
  the title yourself.
- LikeC4 adds an automatic `index` view. The run skips it; define your own views. A model with no view of its own
  stops the run.

### Predicates

Rules apply in order; each one works on what the ones before it left.

| Predicate | Selects |
| --- | --- |
| `include *` | in a scoped view: the element, its children and their neighbours; unscoped: the top-level elements |
| `include a, b.c` | those elements and the relations among everything included |
| `include shop.*` | the direct children of `shop` |
| `include shop.**` | every descendant of `shop` that has a relation to what is included |
| `include * -> shop.db` | the relations into `shop.db`, with their sources |
| `include shop.api -> *` | the relations out of `shop.api`, with their targets |
| `exclude payments` | removes an element that an earlier rule included |
| `exclude * where kind is externalSystem` | removes every external system; `kind is person`, `tag is #name`, joined with `and`, `or` |

### Styles a view may set

```likec4
    style shop.jobs { color amber }
    include shop.api with { color amber }
```

Only an element's `color` changes the picture, and only through the names [look.md](look.md) lists. A view cannot
change a relation's line: set `line` on the relation in the model. Shapes and sizes are ignored, and `spec.c4`
already fixes every box at the size the card needs; never change its `size` or `sizing`.

### Groups

A `group` draws a dashed box round some elements of one view without a parent element in the model: a trust zone, a
team, a layer. It belongs to the view, not the model, so other views do not see it.

```likec4
  view zones of shop {
    title 'Trust zones'
    include customer
    group 'Public' {
      include shop.webapp
    }
    group 'Private' {
      include shop.api
      group 'Data' {
        include shop.db
      }
    }
  }
```

- The box is headed `PUBLIC · GROUP` and always dashed: a group is a logical grouping, never a machine. Groups nest; a
  group inside another is outlined, not filled.
- The title is the group's key in `layout.json`, as an id is an element's: renaming a group moves it as if it were new,
  and two groups of one view with the same title are told apart by their order.
- Put elements of one level in the groups (the containers of a view `of` their system, the systems of a context view).
  A boundary wins over a group: when the view also draws the element that holds them, the children stay in its box
  and the group is drawn empty.
- Use a group when the grouping answers the view's question (who owns what, what is exposed) and is not already in the
  model; a real system or container boundary stays an element.

### Layout

```likec4
    autoLayout LeftRight 120 80
    rank source { customer }
    rank sink { shop.db, shop.jobs }
    rank same { shop.api, shop.worker }
```

- `autoLayout TopBottom|LeftRight|BottomTop|RightLeft [rankSep [nodeSep]]`: the direction of the main flow, then the
  space between ranks and between boxes of one rank, in pixels. The converter makes every route orthogonal itself, so
  no `routing` setting is needed.
- `rank source { }` puts elements in the first rank (people on top), `rank sink { }` in the last (stores at the
  bottom), `rank same { }` side by side. Ranks inside a boundary may be ignored by Graphviz; `same` always holds.

## Dynamic views

A dynamic view is one flow told as numbered steps. A step with a relation behind it in the model shows the relation's
technology; a step without one shows the `technology` in its body, or none.

```likec4
views {
  dynamic view checkout {
    title 'Web Shop: checkout'
    variant sequence
    customer -> shop.webapp 'Places the order'
    loop 'each item in the basket' {
      shop.webapp -> shop.api 'Reserves stock' { technology 'JSON/HTTPS' }
    }
    alt {
      when 'card' {
        shop.api -> payments 'Charges the card'
      }
      when 'invoice' {
        shop.api -> shop.db 'Records the invoice'
      }
    }
    opt 'a coupon was entered' {
      shop.webapp -> shop.api 'Applies the coupon'
    }
    par {
      shop.api -> shop.db 'Saves the order'
      shop.api -> shop.jobs 'Queues the receipt'
    }
    shop.webapp <- shop.api 'Confirms the order'
  }
}
```

- `a -> b 'label'` is a call; `a <- b 'label'` is b answering a. Write a return as its own step with `<-`, never as
  `b -> a`.
- `variant sequence` draws lifelines and frames; leave it out (or write `variant diagram`) to draw cards and numbered
  arrows. [views.md](views.md) says which to pick.
- The blocks the picture draws are `loop 'condition'`, `opt 'condition'`, `alt` whose branches are each
  `when 'condition'`, and `par`. Give every branch its own `when` with its condition. Blocks nest, except `par` inside
  `par`.
- `break`, `try`, `catch`, `finally` and `else` are valid LikeC4 but not drawn: the run stops on them with exit 4.
  Write a failure path as an `alt` branch instead.
- Use leaf elements (containers or components) as the actors of a sequence, not the boundary that holds them.

## Deployment

```likec4
deployment {
  environment prod 'Production' {
    node cluster 'Kubernetes cluster' {
      technology 'EKS'
      node app 'App pods' { instanceOf shop.api }
      node data 'Database' { instanceOf shop.db }
    }
  }
}

views {
  deployment view production {
    title 'Web Shop: production'
    include prod, prod.**
    autoLayout TopBottom
  }
}
```

- `environment` and `node` are the deployment kinds; nodes nest. `instanceOf <element>` places a container of the
  model on the node; name it (`primary = instanceOf shop.api`) when one node runs two of the same.
- The relations among deployed containers come from the model; write none here unless the deployment adds one.
- Infrastructure that is not a container of the system (an ingress, a load balancer, a gateway) is a `node` with no
  `instanceOf`, drawn as a card. The traffic it routes is a relation written here, between deployment paths:
  `prod.cluster.ingress -> prod.cluster.app.api 'Routes /api to' { technology 'HTTPS' }`. Point it at the instance
  (`app.api`, the node's path and the element's id), not at the node that holds it, so the arrow ends on a card.
- `include prod, prod.**` keeps the environment and every node inside it. `include prod.**` alone drops the nodes
  that carry no relation.

## Gotchas

- A validation error prints `file:line: message` and stops the run with exit 2. Fix every line it names, the first
  one first, since a later error is often a consequence of it.
- A relation's technology written as a second quoted string is lost (it becomes the description).
- `size`, `sizing` and `shape` changed in `spec.c4` break the card sizes; the run expects every box at LikeC4's 240 x
  135. A kind of your own in `kinds.c4` needs `size small; sizing fixed` for the same reason.
- `color teal` (or `purple`, `orange`, `pink`) without its `color` line in `kinds.c4` stops the run: "Could not
  resolve reference to CustomColor".
- Never name a view `index`: the run skips that id, whether LikeC4 made it or you did.
- LikeC4 1.62 accepts `routing ortho` in a view although its docs say otherwise; the run ignores it, since it
  makes every route orthogonal itself: leave it out.
- LikeC4 1.62.0 asks for Node 22.24 or later and runs on 22.23 with a warning; the run checks Node first.
