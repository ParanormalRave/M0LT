# M0LT

**A night shift of AI agents that upgrades your Node.js dependencies while you sleep, and leaves you an honest Morning Report.**

Built with [Tirion](https://github.com/tirioncode/tirion) · Runs on [Omega](https://github.com/future-agi/omega) · Checked by [SonarQube Cloud](https://sonarcloud.io/project/overview?id=ParanormalRave_M0LT)

[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=ParanormalRave_M0LT&metric=alert_status)](https://sonarcloud.io/project/overview?id=ParanormalRave_M0LT)

- **Live Morning Report:** https://m0lt.paranormalrave.dev
- **6-hour run log:** [`runs/night-shift.log`](runs/night-shift.log) (unattended from 21:53 to 04:21 UTC and beyond, 22–23 Dec 2026, from line 126)
- **Pull-the-plug test:** [`runs/pull-the-plug-test.log`](runs/pull-the-plug-test.log) (killed mid-Tester, Omega resumed from its checkpoint)
- **A real fix by Tirion:** [m0lt-demo-app PR #1](https://github.com/ParanormalRave/m0lt-demo-app/pull/1), with SonarQube "Quality Gate passed"
- Built for the WeMakeDevs **Night Shift** hackathon (Sonar × Future AGI)

---

## The crew

| Agent | Job |
|---|---|
| **Scout** | Clones the target repo and finds dependencies with a newer **stable** version |
| **Sentry** | Checks the current versions against [OSV.dev](https://osv.dev) and marks vulnerable ones **URGENT** |
| **Tester** | Tries each upgrade **alone** in a clean Podman container (2 GB memory, 2 CPUs, hard timeout) |
| **Fixer** | Hands an upgrade that breaks the tests to **Tirion** (headless, at most 2 attempts), re-tests the patch, pushes a `m0lt/fix-*` branch, opens a **draft** PR and reads the **SonarQube quality gate** |
| **Herald** | Builds the Morning Report and posts a summary to Discord |

## Verdicts

| Verdict | Meaning |
|---|---|
| 🔴 **URGENT** | The current version has a known vulnerability. Always reported first |
| 🟢 **FIXED** | It broke, Tirion fixed it, the tests pass **and** the SonarQube gate passed |
| 🔵 **SAFE** | Tests pass on the new version as it is |
| 🟡 **REVIEW** | Needs a human: for example the gate didn't pass, or a network error stopped the test (retried next cycle) |
| ⚫ **BREAKS** | Still failing after Tirion's attempts. The report says why |

The store refuses **FIXED** unless there is a `m0lt/fix-*` branch **and** the gate says `PASSED`. M0LT never pushes to `main`. A human reviews the draft PR in the morning.

## How it runs on Omega

`src/omega-run.ts` runs the night shift as an Omega workflow:
- Each agent is an Omega `toolStep` that calls M0LT's own tested code (`src/run.ts` stages).
- After every agent, Omega emits `workflow.checkpointed`, and M0LT saves the checkpoint to `runs/omega-checkpoint.json` (temp file + rename, so a crash mid-write keeps the old one). The history goes to `runs/omega-checkpoints.jsonl`.
- On start, if a checkpoint exists, M0LT calls `runner.resume(...)`: **finished agents are not run again**.
- Inside an agent, a SQLite store (`data/m0lt.db`) records every finished package step, so a resumed agent skips the packages it already finished.
- Every step is logged with a timestamp to `runs/night-shift.log`. Between cycles it writes a heartbeat every 5 minutes.

## Pull the plug

Stop M0LT in the middle of a job, start it again, and it carries on:
Try it yourself (uses a throwaway folder, so it doesn't touch real data):

```bash
# terminal 1: watch
mkdir -p /tmp/plug && touch /tmp/plug/night.log && tail -f /tmp/plug/night.log
# terminal 2: run, press Ctrl+C twice while the Tester or Fixer is working, then run it again
M0LT_RUNS_DIR=/tmp/plug M0LT_DB_PATH=/tmp/plug/m0lt.db M0LT_LOG_FILE=/tmp/plug/night.log \
  npx tsx --env-file=$HOME/.m0lt-secrets.env src/omega-run.ts --once
```

## The Morning Report

- **Web:** a short story you tap through (what happened, what's urgent, what Tirion fixed, what went wrong, which agent did what), plus PDF and Markdown downloads. Live at https://m0lt.paranormalrave.dev.
- **Discord:** Herald posts the verdicts with a link to the full report. It only posts when the verdict counts change, so you don't get the same message every hour.
- It is honest by design: network failures, broken upgrades and restarts are shown, not hidden.

## Run M0LT yourself

### Requirements
- Node.js **22.18 or later** (developed on 24)
- **Podman** (rootless)
- **Tirion** CLI with a model set up (any provider Tirion supports; we used free models)
- A **target repo** on GitHub with `package.json` and `npm test`, for example a fork of [m0lt-demo-app](https://github.com/ParanormalRave/m0lt-demo-app)
- A GitHub **fine-grained token** for the target repo only: *Contents: Read and write*, *Pull requests: Read and write*
- *(Optional)* the target repo imported into SonarQube Cloud, and a Discord webhook

### Install
```bash
git clone https://github.com/ParanormalRave/M0LT.git && cd M0LT
npm ci
```

### Secrets
Keep real secrets **outside** the project, in `~/.m0lt-secrets.env` (`chmod 600`):

| Variable | What it is |
|---|---|
| `M0LT_REPO_URL` | The target repo, e.g. `https://github.com/you/your-app` |
| `GITHUB_TOKEN` | The fine-grained token above |
| `SONAR_TOKEN` | Your SonarQube Cloud token |
| `SONAR_PROJECT_KEY` | The **target repo's** SonarQube project key |
| `M0LT_DISCORD_WEBHOOK` | Optional. Where Herald posts |
| `M0LT_REPORT_URL` | Optional. Link to the web report, added to the Discord post |
| `TIRION_BIN` | Path to the Tirion CLI (`command -v tirion`) |
| `M0LT_FIX_MODEL` | Optional. Model the Fixer asks Tirion to use |
| `M0LT_INTERVAL_MINUTES` | Minutes between cycles (default 60) |
| `M0LT_DB_PATH`, `M0LT_LOG_FILE`, `M0LT_RUNS_DIR` | Optional. Default `data/m0lt.db`, `runs/night-shift.log`, `runs/` |

### One cycle
```bash
npx tsx --env-file=$HOME/.m0lt-secrets.env src/omega-run.ts --once
```

### The night shift (laptop, unattended)
```bash
tmux new -s m0lt
cd ~/M0LT && systemd-inhibit --what=idle:sleep:handle-lid-switch --why="M0LT night shift" bash -c \
  'while true; do npx tsx --env-file=$HOME/.m0lt-secrets.env src/omega-run.ts; rc=$?; \
   echo "$(date -Is) system restart run.crashed exit=$rc" >> runs/night-shift.log; sleep 10; done'
# Ctrl+b, d to detach · tail -f runs/night-shift.log to watch
```
`systemd-inhibit` stops the laptop sleeping. The `while` loop restarts M0LT if it ever crashes, and Omega resumes from its checkpoint.

### The report
```bash
npm run api                      # read-only API on :3001 (reads data/m0lt.db)
cd web && npm install && npm run dev
```
Static hosting (how the live site is built): export the API's answers, then build with `VITE_STATIC=true`:
```bash
npm run api &  npx tsx scripts/export-static.ts --latest
cd web && VITE_STATIC=true npm run build
```

### Commands
| Command | What it does |
|---|---|
| `npm test` | 129 tests (store, agents, Fixer, runner, API, report) |
| `npm run typecheck` | TypeScript check |
| `npm run validate` | `omega validate` on the agent spec |
| `npx tsx scripts/repost-report.ts` | Re-sends the latest finished report to Discord |

## Safety

- Never pushes to `main`: only `m0lt/fix-*` branches and **draft** PRs.
- Tirion may only change app code: a guard rejects edits to tests and `package.json` and reverts them.
- At most 2 fix attempts per upgrade. **FIXED** requires passing tests **and** a passing SonarQube gate.
- Tokens are passed to git through the environment, never as command arguments, and are never written to logs or reports.
- Every upgrade is tested in its own Podman container with memory, CPU and time limits.

## Known limitations

- npm projects only (pip, Cargo and Go are future work).
- Free models are not consistent: the same breaking upgrade can be FIXED one night and BREAKS the next. M0LT reports that honestly.
- The agents are deterministic code orchestrated by Omega, and Tirion is the AI worker inside the Fixer. Herald's headline is not written by a model yet.
- The Morning Report is a public, read-only page (no login). It holds no secrets. For a private team, put it behind basic auth or an access proxy.
- `src/run.ts --loop` is the earlier plain-Node runner, kept for tests. The night shift runs on `src/omega-run.ts`.

## AI tools used

- **Tirion** (Sonar): wrote and fixed much of M0LT, and is the Fixer's AI worker at runtime. Models through Tirion: free models on OpenRouter, plus Groq.
- **Claude** (Anthropic): planning, debugging help, the Omega runner, the static report export and the demo video edit.
- **OpenCode**: early coding sessions.

## Team

| Name | Role |
|---|---|
| Mercy Adenubi ([@ParanormalRave](https://github.com/ParanormalRave)) | Lead: agents, Omega night shift, Fixer |
| Chimnonso Chukwudi | Morning Report web UI |
| Matrix Tech Team ([@matrixtechteam](https://github.com/matrixtechteam)) | Logo and brand design |

## License

MIT
