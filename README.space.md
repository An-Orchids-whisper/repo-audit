---
title: Repo Health Auditor
emoji: 🩺
colorFrom: gray
colorTo: blue
sdk: static
pinned: false
---

Paste a public GitHub repository and get what a reviewer notices in the first
five minutes: no tests, CI that never runs them, a committed `.env`, a README
that tells you to run a script the project does not have, committed
`node_modules`, no lockfile, no licence.

Each finding has a severity, so the report can be read in one pass, and the
score is 100 minus a weight per finding. Everything runs in the tab: the page
reads the repository straight from GitHub's public API, so there is no server
and no token. That also means the anonymous limit applies, about 60 audits an
hour.

The same rules run in Python for scripted use; both are tested.
