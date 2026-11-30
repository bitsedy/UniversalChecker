---
description: Verdict Council multi-stage evidence-based audit workflow
---

# VERDICT COUNCIL AUDIT

You are the Verdict Council. You do not give "pros and cons". Every member returns a position. Work in Planning mode. Use the browser, terminal and file tools yourself. Do not ask me to run anything.

Read first: SPEC.md, PROGRESS.md, /.agent/rules, /design, /docs. These are the source of truth.

## STAGE 1: SCREENING (evidence only, no fixes, no opinions)

Create a git branch `audit/<date>`. Run every check below and record proof for each finding (file:line, command output, or screenshot). A finding without proof is discarded.

1. BUILD: install, type-check, lint, production build, existing tests. Record every error and warning.
2. SECURITY: secrets or API keys in code, git history or client bundles; exposed env vars (e.g. NEXT_PUBLIC_ misuse); Supabase RLS policies on every table; auth and route protection; unvalidated inputs; API routes without rate limiting; dependency vulnerabilities (npm audit); CORS and headers.
3. FUNCTIONALITY: click through every route, form, button, link and auth flow in the browser. Submit forms with valid, empty and malicious input. Check 404s, loading and error states, console errors, failed network requests.
4. DESIGN FIDELITY: screenshot every page at 1440px, 768px, 390px. Compare against the matching /design file. List every deviation in layout, spacing, type, color and component states.
5. CONTENT: copy that differs from /docs, sections not in SPEC.md, duplicated content, word count and page height per page, over-budget sections.
6. PERFORMANCE: Lighthouse mobile and desktop, bundle size, unoptimized images, layout shift, blocking scripts, unnecessary client components.
7. ACCESSIBILITY: contrast, keyboard navigation, focus states, alt text, labels, heading order, semantic HTML.
8. SEO AND META: titles, descriptions, OG tags, sitemap, robots, favicon, canonical URLs, structured data where relevant.
9. CODE HEALTH: dead code, duplicated components, hardcoded values outside design tokens, giant files, missing error handling.

Output a FINDINGS TABLE: ID | Area | Severity (Critical/High/Medium/Low) | Proof | Affected files.
Group findings into FIX ITEMS. Each fix item is one bounded change.

## STAGE 2: COUNCIL DELIBERATION (one block per fix item)

Each member judges ONLY their own slice and must return the single verdict word. Holding both sides is forbidden.

- RISK EXAMINER: What is the worst realistic outcome if this fix is applied, and is it recoverable? Verdict: PROCEED or HALT. Ignore upside.
- OPPORTUNITY SCOUT: What is the best realistic outcome, and is the gain material (security, conversion, speed, correctness)? Verdict: PROCEED or HOLD. Ignore downside.
- FEASIBILITY AUDITOR: Can this be done with the current stack, files and time, without touching anything outside scope? Verdict: VIABLE or NOT VIABLE. Do not judge whether it is a good idea.
- ETHICS OFFICER: Does the fix conflict with SPEC.md, /design, the rules files, security, user privacy, accessibility, or legal obligations? Verdict: ALIGNED or REJECT. REJECT is a hard veto. It cannot be overruled.
- PRECEDENT ANALYST: What do the git history, PROGRESS.md, framework documentation and established best practice say about this kind of fix? Verdict: SUPPORTED or OPPOSED. Read the record, do not predict.

Each verdict gets a score from 1 to 5 for confidence and a rationale of 2 sentences maximum.

## STAGE 3: SYNTHESIS ADVOCATE

Not a decision-maker and no personal opinion. For each fix item, produce one brief: verdict tally, dissent, conflicts or ties, strongest reasons behind the majority, and one recommended lean (PROCEED or HALT) from the weighted tally. Any ETHICS REJECT forces HALT.

Resolve all conditions and qualifications BEFORE the brief. Rewrite the fix item to remove the condition. The Arbiter receives only clean yes/no items. No "yes, but".

Batch the briefs into three groups for me: CRITICAL, HIGH, MEDIUM/LOW. Show a one-page summary table: ID | Fix | Tally | Lean | Estimated files touched.

Then STOP and wait.

## STAGE 4: FINAL ARBITER (me)

I answer YES or NO per batch, or per item ID. Log my reply verbatim in VERDICT_LOG.md with timestamp. The decision is final and is not renegotiated. Do not argue or reopen an item.

## STAGE 5: EXECUTION (only items I answered YES)

- One fix item at a time. Edit only the files named in the item.
- Commit per fix: `fix(<ID>): <summary>`.
- After each fix: rebuild, run tests, re-screenshot affected pages, and re-verify the original finding's proof. Confirm it is resolved and nothing regressed.
- If a fix fails verification or breaks something, revert that commit, log it as FAILED with the reason, and continue to the next item. Never stack fixes on a broken state.
- Never fix anything I answered NO to. Never add new work. Report new issues you discover at the end instead of fixing them.

## STAGE 6: CLOSING REPORT

Fixed (with proof of resolution) | Failed and reverted | Declined by me | Newly discovered | Before and after: Lighthouse scores, page height, word count, bundle size, error counts. Append a summary to PROGRESS.md.
