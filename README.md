# The Particle Atlas

A browser-based particle-life simulator and shared gallery. Each "world" is a
small parameter set (species count, an asymmetric attraction matrix, force and
friction tuning) that the frontend renders live on a toroidal canvas. Visitors
browse a gallery of saved worlds, open one to watch it run, fork and tweak it,
upvote favourites, and publish their own.

The stack is three services:

- **web**: nginx serving the static client and proxying `/api/` to the api.
- **api**: a Node service exposing the worlds REST API.
- **db**: PostgreSQL storing worlds and their vote counts.

## Run

Prerequisites: Docker with Compose v2 (`docker compose`). No local Node install
is needed; everything runs in containers.

From this directory:

```
cp .env.example .env
docker compose -p tidepool-atlas up --build -d
```

The `-p` project name namespaces the containers, network, and volume so the
stack never collides with other Compose projects; use the same name to tear it
down.

Then open:

```
http://localhost:8973
```

Only the web service is published to the host (`8973:80`); the api and db are
reachable only on the internal project network.

## Teardown

Stop and remove everything, including the database volume. Use the same `-p`
value you launched with:

```
docker compose -p tidepool-atlas down -v
```

## Configuration

Copy `.env.example` to `.env` to adjust the local dev credentials. The defaults
(`atlas` / `atlas` / `atlas_dev_pw`) are for local development only.
