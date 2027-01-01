---
name: verify-freehire-mobile
description: Check a change in the running freehire mobile app (Expo web against real data). Use before committing any UI change in this repository.
---

# Verifying the app

Static checks first: `npm ci`, then `npx jest`, `npm run lint`, `npx tsc --noEmit`.

## Run it on web

The production API sends no CORS headers to localhost, so a browser goes through
`proxy.mjs` (beside this file). It forwards GETs only; it answers the session and
private reads itself and never sends a write to production.

```sh
node .claude/skills/verify-freehire-mobile/proxy.mjs &                 # :8080, the dev API base
CI=1 EXPO_PUBLIC_API_BASE=http://localhost:8080 npx expo start --web --port 8099 &
agent-browser --session fh set viewport 390 844 2
agent-browser --session fh open http://localhost:8099                  # first bundle takes ~40s
agent-browser --session fh screenshot /tmp/feed.png                    # always an absolute path
```

- `CI=1` turns file watching off: restart Expo after every edit, or the old bundle is served.
- Light/dark: `agent-browser --session fh set media light|dark`.
- Flags live where the proxy looks: `FLAGS="$(node -p 'require("os").tmpdir()')/freehire-verify"; mkdir -p "$FLAGS"`.
- Signed in (fake Pro user with a few skills): `touch "$FLAGS/signed-in"`, then reload. Every job
  then offers auto-apply; starting one, its list, its setting and its chat live in the proxy's
  memory, so nothing reaches an employer.
- A worst-case card on top of the feed: `touch "$FLAGS/extremes"`.
- Failures and slowness: `$FLAGS/knobs.json`, read on every request, no restart. Keys are
  regexes over `METHOD /path`: `{"delay":{"POST .*/auto-apply$":3000},"fail":{"GET /api/v1/me/plan":500}}`.
  `"plan":"free"` drops Pro; `"syncMs":8000` makes every check narrate, slowly enough to leave
  or type in the middle of it. Delete the file afterwards.
- The proxy's memory (attempts, transcript) resets with it. Restart the proxy alone with
  `kill $(lsof -nP -tiTCP:8080 -sTCP:LISTEN)`, then start it again.
- A real double tap is `agent-browser mouse move/down/up` twice, 100 ms apart.
- The swipe panels put a second, covered "Save job"/"Hide this job" button in the
  tree: click the refs nested inside a card.

## What web does not cover

Icons are SF Symbols on iOS and swipe gestures, the share sheet and VoiceOver are
native. Those need a simulator (`npx expo run:ios`) or a device.
