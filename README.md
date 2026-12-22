# M0LT

**Shed outdated dependencies, overnight.**

M0LT is a crew of AI agents that works the night shift on your Node.js project. While you sleep, it finds outdated and vulnerable packages, tests every upgrade in a throwaway sandbox, uses Tirion to patch the ones that break, checks those fixes with SonarQube, and leaves a **Morning Report** waiting for your team.

> Dependabot tells you what's outdated. M0LT tells you what's safe to upgrade, fixes what isn't, and proves it.

Built for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift): **built with Tirion, run on Omega.**

[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=REPLACE_WITH_PROJECT_KEY&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=REPLACE_WITH_PROJECT_KEY)

> 🚧 **Status:** under active development (17–23 Dec 2026). Sections marked *(planned)* are not built yet.

---

## The crew

| Agent | Job |
|---|---|
| **Scout** | Reads `package.json` and the lockfile, and lists packages with a newer **stable** release |
| **Sentry** | Checks every current version against [OSV.dev](https://osv.dev) for known vulnerabilities |
| **Tester** | Tries each upgrade on its own in a fresh Podman container: install, build, test |
| **Fixer** | Sends breaking upgrades to **Tirion** for a patch, re-tests it, and pushes a branch for **SonarQube** to check |
| **Herald** | Writes the Morning Report and posts a summary to Discord |


The agents run on **[Omega](https://github.com/future-agi/omega)** with role-based coordination, crash-resumable execution, and a readable timeline log.

## Verdicts

Every upgrade ends the night with exactly one verdict:

| Verdict | Meaning |
|---|---|
| 🟢 **SAFE** | Installs, builds and passes all tests. Merge it. |
| 🟢 **FIXED** | It broke. Tirion patched it, the tests pass, and the SonarQube quality gate passed. Review the PR. |
| 🟡 **REVIEW** | Tests pass, but it's a major version jump or the changelog lists breaking changes. |
| 🔴 **BREAKS** | Still failing after the Fixer's attempts. The report says why. |
| 🔴 **URGENT** | The current version has a known CVE. Always listed first. |

## Pull the plug, it keeps going

Every step has a unique key (for example `run-17/tester/axios@1.7.4`) and is checkpointed the moment it finishes. Kill M0LT at any point, start it again, and it skips finished work and carries on from the last saved step. Each sandbox starts clean, so a half-finished step can safely be run again.

## How it works

```
             ┌────────┐   ┌────────┐   ┌────────┐   ┌────────┐   ┌────────┐
target repo →│ Scout  │ → │ Sentry │ → │ Tester │ → │ Fixer  │ → │ Herald │→ Morning Report
             └────────┘   └────────┘   └────────┘   └───┬────┘   └────────┘  + Discord
                                                        │
                                              Tirion patch → SonarQube gate
     ─────────────── every finished step is checkpointed (SQLite) ───────────────
```

## Tech stack

- **Agents:** [Omega](https://github.com/future-agi/omega) (TypeScript)
- **Built with:** [Tirion](https://www.tirioncode.com), Sonar's coding agent
- **Code quality:** SonarQube Cloud (quality gate on `main` and on every Fixer branch)
- **Runtime:** Node.js 22.18+ and TypeScript
- **Sandbox:** Podman (Docker works too)
- **Checkpoints:** SQLite
- **Data:** npm registry and the OSV.dev API
- **API:** Express (read-only; serves the Morning Report)

## Getting started

### Requirements

- Node.js **22.18 or newer** (required by Omega)
- Podman or Docker
- An LLM provider key for Omega and Tirion
- A Discord webhook URL (optional, for alerts)

### Install

```bash
git clone https://github.com/REPLACE_WITH_ORG/m0lt.git
cd m0lt
npm install
cp .env.example .env   # then fill in your keys.
```

### Run the API (mock data for now)

```bash
npm run dev
curl http://localhost:4000/api/reports/latest
```

### Run a night shift *(planned)*

```bash
npm run shift -- --repo https://github.com/OWNER/target-app
```

### Run with containers *(planned)*

```bash
docker compose up    # or: podman compose up
```

## API

Read-only JSON API used by the Morning Report page.

| Method | Endpoint | Returns |
|---|---|---|
| GET | `/health` | Status, current run, last checkpoint time |
| GET | `/api/runs` | All night runs, newest first |
| GET | `/api/runs/latest` | Latest run summary |
| GET | `/api/runs/:runId` | One run: timings, totals, restarts survived |
| GET | `/api/runs/:runId/upgrades` | Every package with its verdict |
| GET | `/api/runs/:runId/log?after=:id` | Timeline log, paginated |
| GET | `/api/reports/latest` | Latest Morning Report |
| GET | `/api/reports/:runId` | Morning Report for one night |
| GET | `/r/:runId` | The Morning Report page |

## Project structure

```
src/
  agents/   Scout, Sentry, Tester, Fixer, Herald
  api/      Express server for reports and logs
  store/    Checkpoints and the timeline log (SQLite)
  mock/     Mock data used while the agents are being built
```

## Environment variables

| Variable | Purpose |
|---|---|
| `PORT` | API port (default `4000`) |
| `DISCORD_WEBHOOK_URL` | Where Herald posts the summary |
| `GITHUB_TOKEN` | Lets the Fixer push branches to the target repo |
| `SONAR_TOKEN` | Lets Herald read quality gate results |

Never commit `.env`. It's already listed in `.gitignore`.

## Roadmap

- [x] Plan, contract and mock API
- [x] Scout and Sentry
- [x] Checkpoints and resume
- [x] Tester in Podman sandboxes
- [x] Morning Report and Discord
- [x] Fixer: Tirion patches checked by SonarQube
- [ ] 6+ hour unattended run log
- [ ] Later: pip, Cargo and Go support; Telegram and email alerts

## Team

| Name | Role |
|---|---|
| Rave ([@ParanormalRave](https://github.com/ParanormalRave)) | Team lead, agent core |
| _Teammate_ | Fixer and quality |
| _Teammate_ | Morning Report |
| _Teammate_ | Demo and docs |

## License

MIT
## Run M0LT on your own laptop

M0LT watches one GitHub repository. Each night it upgrades that repo's dependencies in a sandbox, fixes what breaks with Tirion, checks every fix with SonarQube Cloud, and posts a Morning Report to Discord.

### What you need

| Tool | Version | Why |
|---|---|---|
| Linux (or macOS/Windows with a Podman machine) | any recent | Linux is what we tested on |
| [Node.js](https://nodejs.org) | 24 or newer | M0LT uses Node's built-in SQLite |
| [Podman](https://podman.io) | 4 or newer, rootless | Every upgrade is tested inside a throwaway container |
| git | any | Scout clones the target repo |
| [Tirion](https://tirion.ai) CLI | 0.5 or newer, with a model set up | The Fixer runs Tirion headless to repair broken code |

You also need these accounts. All of them have a free tier:

- **GitHub**: a [fine-grained token](https://github.com/settings/personal-access-tokens) for the **target repo only**, with **Contents: Read and write** and **Pull requests: Read and write**. The Fixer only ever pushes `m0lt/fix-*` branches and opens **draft** pull requests. It never touches `main`.
- **SonarQube Cloud**: the target repo imported as a project with automatic analysis on, and a token from *My Account → Security*.
- **Discord**: a webhook URL for the channel that gets the Morning Report.

### 1. Install

```bash
git clone https://github.com/ParanormalRave/M0LT.git
cd M0LT
npm ci
npm test            # every suite should pass
```

Check Podman works:

```bash
podman run --rm docker.io/library/node:24-slim node --version
```

### 2. Add your secrets

Keep real secrets **outside** the project folder, so no agent working in the folder can read them:

```bash
cp .env.example ~/.m0lt-secrets.env
chmod 600 ~/.m0lt-secrets.env        # only you can read it
```

Then fill in `~/.m0lt-secrets.env`:

| Variable | What it is |
|---|---|
| `M0LT_REPO_URL` | The repo M0LT watches, e.g. `https://github.com/you/your-app.git` (https only) |
| `GITHUB_TOKEN` | The fine-grained token above |
| `SONAR_TOKEN` | Your SonarQube Cloud token |
| `SONAR_PROJECT_KEY` | The target repo's SonarQube project key, e.g. `you_your-app` |
| `M0LT_DISCORD_WEBHOOK` | Where the Morning Report goes |
| `M0LT_REPORT_URL` | Optional. Link to the web report, added to the Discord message |
| `TIRION_BIN` | Path to the Tirion CLI. Find it with `command -v tirion` |
| `M0LT_FIX_MODEL` | Optional. Model the Fixer asks Tirion to use. If unset, Tirion uses its own Build model |
| `M0LT_INTERVAL_MINUTES` | Optional. Minutes between cycles in loop mode. Default `60` |
| `M0LT_DB_PATH` | Optional. Default `data/m0lt.db` |
| `M0LT_LOG_FILE` | Optional. Default `logs/m0lt.log` |

### 3. Try one night

```bash
npx tsx --env-file=$HOME/.m0lt-secrets.env src/run.ts
```

This runs one full cycle: **Scout → Sentry → Tester → Fixer → Herald**. Progress goes to `logs/m0lt.log`, not the screen:

```bash
tail -f logs/m0lt.log
```

### 4. Run it overnight

```bash
tmux new -s m0lt
systemd-inhibit --what=idle:sleep:handle-lid-switch --why="M0LT night shift" \
  bash -c 'while true; do npx tsx --env-file=$HOME/.m0lt-secrets.env src/run.ts --loop; sleep 10; done'
```

- `--loop` runs a cycle every `M0LT_INTERVAL_MINUTES` and writes a heartbeat line every 5 minutes while idle.
- `systemd-inhibit` stops the laptop from sleeping while M0LT runs.
- The `while` loop restarts M0LT if it ever crashes. Every finished step is checkpointed in SQLite, so a restarted run **resumes where it stopped** instead of starting over.
- Detach with `ctrl+b` then `d`. Come back with `tmux attach -t m0lt`.

On a server, use a systemd service instead, with `Restart=always` and `EnvironmentFile=` pointing at your secrets file.

### 5. Read the Morning Report

The report arrives in Discord. To open the full web version:

```bash
npm run api                 # terminal 1: read-only API on port 3001
cd web && npm install && npm run dev    # terminal 2: open http://localhost:5173
```

Add `?sample=example` to the address to see a labelled example report without running anything.

### Try it on our demo repo

[`m0lt-demo-app`](https://github.com/ParanormalRave/m0lt-demo-app) is a tiny Express 4 app with one test. Upgrading it to Express 5 breaks it on purpose, because Express 5 removed `req.param()`. Point `M0LT_REPO_URL` at it to watch the whole crew work: the Tester catches the break, Tirion rewrites the route, SonarQube checks the fix, and the Morning Report marks it **FIXED**.

### Useful commands

| Command | What it does |
|---|---|
| `npm test` | All unit tests (API, store, every agent, runner) |
| `npm start` | Loop mode. Reads its config from the environment |
| `npm run run:once` | One cycle. Reads its config from the environment |
| `npm run api` | The read-only API the web report uses |
| `npm run typecheck` | TypeScript check |

### Known limitations

- If `npm install` fails inside the sandbox because of the **network**, the Tester currently records it as a failed test, so the Fixer may try to fix code that isn't broken. Run M0LT on a stable connection.
- Free model tiers have daily request limits. If the Fixer's model is rate-limited, the upgrade is marked **BREAKS** and retried on the next night.
- Only `npm` projects with a `package.json` are supported.