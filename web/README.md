# M0LT Morning Report

The page people open from Discord: `/r/:runId`, or the latest night at `/`.

```bash
npm install
npm run dev      # needs the M0LT API on port 3001 (npm run api in the main folder)
npm test
npm run build    # output goes to web/dist
```

Add `?sample=example` to the address to open the team's example report
(`docs/morning-report.example.json`). Other made-up nights: `built` (what `buildReport` makes
today), `mixed`, `perfect`, `saved`, `rough`, `danger`, `review`, `nofix`, `unchecked`, `quiet`,
`running`, `stopped`. Samples are always labelled, and a failed request never falls back to them.

## Where things are

- `src/api` loads the night
- `src/story` decides what kind of night it was, which cards to show and what they say
- `src/opening` is the 3D opening, where the snake sheds its skin and becomes the logo
- `src/type` fits the words to any screen and animates them
- `src/sound` makes every sound in the browser, so there are no audio files
- `src/components` holds the cards and the share picture

## Needed from the API server

1. Serve `web/dist`, and return its `index.html` for `/r/:runId`.
2. Serve the real run from the store, not `mock-report.json`.
3. Fill in `cve`, `testsPassed`, `testsTotal`, `changelog`, `oldest` and the real time of each agent.
4. Optional report fields: `status` ("running", "finished" or "failed") and `cveCheck` ("ok" or "failed").
5. Log a line whose event contains "resumed" after a restart, and "skip" lines for finished steps.
