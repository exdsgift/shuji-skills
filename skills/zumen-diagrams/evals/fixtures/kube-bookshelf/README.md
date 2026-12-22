# Bookshelf

A book catalogue. The web front end calls the catalog service through the ingress; the catalog service keeps its
books in a PostgreSQL StatefulSet. Manifests are in `k8s/`, applied to one cluster in the `bookshelf` namespace.
