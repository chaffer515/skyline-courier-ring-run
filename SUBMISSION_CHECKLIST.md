# Submission checklist — "Make the best flight game"

Bounty: https://make.fun/bounty/best-flight-game-20261219-1200
**Deadline: today 2026-12-20 20:00 Asia/Shanghai (12:00 UTC).** Target: submit well before, ideally by 18:00.

Prize: $100 USDC pool, 50 paid places (1st $20). Judging is blind pairwise
comparison by an AI judge using the screenshots and a source outline, with
Swiss rounds for the top 200.

## Verified from the public bounty page and kit (2026-12-20)

- Deliverables: public GitHub repo owned by your account, OSI license,
  `main.ts` (Node 22) at repo root, `vendor/makefun-game.ts` copied from the
  kit unchanged, `game/` static files with `index.html`, 3–4 screenshots
  under `screenshots/`, AI transcripts.
- Screenshots must show a cockpit or chase view over recognisable terrain,
  the aircraft in frame with instruments lit, a runway or target ring
  ahead, and altitude, speed and heading on the HUD. Kit caps: max 4
  screenshots, each ≤ 256 KiB, PNG or JPEG; dossier limits: long side
  ≤ 1280 px, short side ≥ 480 px.
- Needs Node.js 22.18+ and a desktop browser. Local Node here is v24.22.1.
- The public brief contains **no entry-fee line**. Public evidence points to
  free entry, but $0 is not stated explicitly.
- At most 10 submissions a day and 20 in all; your last submission before
  the deadline is your final entry unless you pick an earlier one.

## Still unverified (behind sign-in)

- Whether the submission form shows an entry fee (verify it shows $0 / no
  fee before confirming — this was the reason for choosing this bounty).
- Submission form fields, repo-ownership check mechanics, transcript upload
  format, and any wallet signature prompts.

## What remains for you

1. **GitHub**: create a public repository under your own GitHub account and
   push this folder's contents (repo root = this directory). Keep `main.ts`,
   `vendor/`, `game/`, `screenshots/`, `LICENSE` as they are.
2. **make.fun sign-in**: sign in (18+), link/bind your Solana wallet and
   GitHub account as the site asks.
3. **Fee check**: on the submission form, confirm the entry fee is $0 / no
   fee is charged before you confirm. If a fee appears, stop and decide —
   the game is modular and can be reworked for tomorrow's horror bounty.
4. **Submit**: repo URL + commit, upload/select the 4 screenshots in
   `screenshots/`, upload the AI session transcripts with secrets redacted
   (the kit CLI `node cli/makefun.mjs` in the downloaded kit handles
   bundling; bundle from the top-level session after all work finishes).
5. **Wallet signature**: sign the entry message when prompted (the signing
   wallet is the payout wallet).
6. **Deadline**: finish before **20:00 Asia/Shanghai today**. If a first
   submission goes through early, a later improved submission replaces it
   (last one counts), so submit early and iterate if time remains.

## Local verification already done

- `node serve.ts` serves the game; headless Chrome loads it with no console
  errors (see test notes in the handoff report).
- `MAKEFUN_OUTPUT_DIR=out node main.ts` produces `out/dossier.json` with no
  refusals.
- Screenshots are real frames staged by the game's own autopilot
  (`game/src/shots.js`, scenes in `shots.json`), 1280×720 JPEG ≤ 256 KiB.
