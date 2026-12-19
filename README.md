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
![Uploading image.png…]()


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
- [ ] Scout and Sentry
- [ ] Checkpoints and resume
- [ ] Tester in Podman sandboxes
- [ ] Morning Report and Discord
- [ ] Fixer: Tirion patches checked by SonarQube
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
