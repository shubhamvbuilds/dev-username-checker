# Daily visitor count (short design)

Date: 2026-12-01. Status: approved by owner ("do ur pick").

**Intent.** Social proof on the page: show how many people used OneHandle today.

**Approaches considered.**
- A. Count searches ("312 handles checked today"): simplest, but counts searches, not people.
- B. Count unique people per day (**chosen**): a one-way daily fingerprint per visitor, counted once.
- C. Both numbers: busier line, little extra value.

**Design (B).**
- A person is counted when they run a real search (`/api/check` without `suggestion=1`), not on page view.
- Fingerprint = HMAC-SHA256(key = `VISITOR_SALT` secret + UTC day, message = IP + "|" + User-Agent), hex. The raw IP and User-Agent are never stored. The day is part of the key, so fingerprints can't be linked across days.
- D1 table `visitors(day, hash)`, primary key `(day, hash)`, `WITHOUT ROWID`; `INSERT OR IGNORE`, so about 1 write per new visitor per day. Rows older than 2 days are deleted.
- `GET /api/stats` returns `{ day, people }`. It is cached at the edge for 60 seconds, so page views cost almost no database reads.
- The page shows `● 128 developers checked a handle today` under the search box, **only when people ≥ 20**, so a new product never shows "3 people today". It resets at midnight UTC.
- Recording is best-effort (`waitUntil`, errors swallowed): counting must never slow down or break a search.

**Non-goals.** No per-user tracking, no history charts, no owner dashboard (Cloudflare Web Analytics covers that if wanted).

**Claude's calls.** The threshold is 20. The day is UTC. The copy says "developers". A missing `VISITOR_SALT` (local dev) falls back to a fixed dev salt.
