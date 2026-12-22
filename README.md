# ShelfProof for Azoma

**Live Demo:** <https://roboht.github.io/shelf-proof/>

ShelfProof is an instant 5C Agentic Shelf preflight, Answer Integrity claim verifier, 10-guard Action Bank pre-publish QA gate, On-Demand Digital Twin hybrid-retrieval simulator, Shift-Share citation drift attribution lab, and 48-case evaluation harness built directly from hands-on testing of Azoma (`app.azoma.ai`, `demo.azoma.ai`, `app.ecomtent.ai`, `help.azoma.ai`, and `www.azoma.ai`) on December 21–22, 2026.

![ShelfProof 5C Agentic Shelf & Technical GEO Preflight](docs/uat/01-shelf-preflight.png)

## Why I built it

Signing up on Azoma's Auth0 portal (`ecomtent.us.auth0.com`) and auditing `app.azoma.ai`, `demo.azoma.ai`, `www.ecomtent.ai`, all 15 articles on `help.azoma.ai`, and `www.azoma.ai`'s public Technical GEO / canonical AI surfaces surfaced six concrete engineering and UX gaps:

1. **Unprovisioned self-serve dead-end across `app.azoma.ai`, `demo.azoma.ai`, and `www.ecomtent.ai`:** `www.ecomtent.ai` advertises *"Get Started Free"* and `app.azoma.ai` / `demo.azoma.ai` expose public Auth0 sign-up, yet verified sign-ups redirect straight to `app.azoma.ai`'s *"Your account hasn't been provisioned yet"* gate while exposing 18 sidebar links (14 unlocked routes like `/share-of-voice/` and `/technical-foundations/` that change browser URLs while rendering the same Contact Sales card). Meanwhile, `help.azoma.ai` documents a ~1-month data maturation wait, zero manual on-demand prompt re-runs, and manual Azoma-staff QA on every Action Bank item.
2. **Broken `llms.txt` redirect (`HTTP 308 -> NO_DNS`):** Although `/crawler-optimization` explicitly pitches checking *"for proper llms.txt implementation"*, `GET https://www.azoma.ai/llms.txt` returns HTTP 308 redirecting to `https://root.azoma.ai/llms.txt`, which fails DNS resolution (`NO_DNS`).
3. **Template entity collisions on `/agents/shopify-soph` and `/agents/google-ai-mode`:** `/agents/shopify-soph` serves `<title>Answer Engine Optimization for Instacart Clementine | Azoma</title>`, an `<h2>` reading `Instacart Clementine Questions`, and body typos (`ofr`, `atalogue`). `/agents/google-ai-mode` serves a copied `<title>Answer Engine Optimization for Google Gemini | Azoma</title>` (and returned a 46,858-byte generic fallback shell under raw PowerShell HTTP GET on Dec 21).
4. **Canonical agent-count contradictions across `/ai-instructions` and `help.azoma.ai`:** `/ai-instructions` (*"treat this page as a canonical source"*) states 22 agents, lists 9 + 8 + 4 = 21 in one section (omitting Perplexity and Shop App Soph), and lists 9 + 9 + 4 = 22 in Key Facts. `help.azoma.ai` opens with 23 agents, says 22 mid-page while listing 10 + 9 + 4 = 23, and claims 9 answer engines while listing only 8 (omitting Google AI Mode) alongside typos (`Alexa for SHopping`, `Instacard`, `Boots I`, `Walmar Sparky`).
5. **Empty `/changelog` (`No items`) and stale `/careers` links:** `/changelog` renders `No items`, while `/careers` shows 4 closed LinkedIn GTM/CS roles even as active post-Series-A Ontario engineering roles live on LinkedIn / MaRS.
6. **Hard AI engineering problems behind the 5 Cs:** Catching claim-level SKU hallucinations hidden inside positive-sentiment AI answers (Answer Integrity / C4), automating pre-publish Action Bank QA before human review, simulating Digital Twin hybrid retrieval on demand without waiting 30 days, and mathematically separating engine-side citation shifts (like Azoma's published July–September 2026 ChatGPT study) from competitor gains or PDP regressions.

## What ShelfProof does

### 1. Instant 5C Agentic Shelf & Technical GEO Preflight
- Scores any SKU or brand route out of 100 across **C1 Completeness, C2 Context, C3 Citations, C4 Correctness, and C5 Customer Acquisition** plus per-agent readiness across **Alexa for Shopping (COSMO/Rufus)**, **Walmart Sparky**, **ChatGPT Shopping (ACP)**, and **Google Gemini / AI Mode (UCP)**.
- Interactive live controls let reviewers edit price, stock, title, `llms.txt` status/DNS, SSR word count, and HTML metadata and watch scores, findings, and the exportable **AMP/1.0-draft Canonical JSON Manifest** update immediately.
- Includes a runnable live CLI auditor (`npm run audit:live`) that reproduces the live `azoma.ai` checks directly from the terminal.

### 2. Answer Integrity (C4) Claim-Level Hallucination Verifier
- Decomposes multi-agent AI answers into atomic clauses and checks exact numeric/unit parity (pack count, protein grams, calories, price/currency, CCA, warranty months, agent counts), negation and allergen polarity inversions (*unbleached / chlorine-free* vs *oxygen-bleached*, *soy-free* vs *contains soy lecithin*), prohibited claims, and unauthorized 3P buy-link hijacks.
- Highlights conflicting character spans using exact `[start, end]` offsets, surfaces the **"Positive Sentiment Yet Factually Wrong"** trap that sentiment-only monitoring misses, and generates source-mapped correction actions grounded in Azoma's 38M-citation engine splits.

![Answer Integrity Claim-Level Verifier](docs/uat/02-answer-integrity.png)

### 3. Action Bank 10-Guard Pre-Publish QA Gate & On-Demand Digital Twin Re-Run
- Runs 10 deterministic compliance and brand-safety guards across **Product Listings (Amazon/Walmart PDP)**, **Website FAQ + JSON-LD**, **Reddit**, and **PR / Earned Media** drafts (AMP approved claims, numeric parity, negation/allergen safety, marketplace promo urgency, title length/ALL-CAPS cap, competitor defamation, COSMO context coverage, Reddit disclosure/anti-astroturf guard, FAQPage JSON-LD validation, and entity/typo hygiene).
- One-click **Auto-Repair Draft** produces an AMP-compliant version that passes every critical guard, and runs an instant **Before vs. After Digital Twin Hybrid Retrieval (BM25 + Semantic Concept Ontology + Persona Hard Constraints)** simulation showing predicted rank and SOV lift (pp).

![Action Bank 10-Guard QA & Digital Twin Simulator](docs/uat/03-action-bank-qa.png)

### 4. Shift-Share Citation Drift & SOV Root-Cause Attribution Lab
- Uses symmetric Shapley / Oaxaca-Blinder decomposition over Azoma's published 38M-citation engine splits (including the real July–September 2026 ChatGPT shift where Earned Media dropped 45.2% -> 22.5%, UGC dropped 19.1% -> 0.5%, and `brand.com` jumped 1.7% -> 21.5%) to separate observed SOV delta into **Engine Retrieval Drift**, **Competitor Displacement**, and **Own SKU/Site Readiness** with exact mathematical conservation (`< 0.01 pp` error).
- Dynamically re-prioritizes the Action Bank queue by marginal expected SOV headroom under the new citation weights.

![Citation Drift Attribution Lab](docs/uat/04-citation-drift.png)

### 5. 48-Case Deterministic & Adversarial Eval Harness + Archived Live Receipts
- Runs all 48 real and adversarial cases live in the browser and in CI (`npm test`), comparing a **Naive Baseline** (**11/48**, 22.9%) against **ShelfProof** (**48/48**, 100%) across all 5 suites.
- Archives all 6 live screenshots captured from Azoma on December 21–22, 2026 in [`docs/evidence/`](docs/evidence/) and renders them directly inside the **Live Azoma Audit** tab.

![48-Case Eval Harness](docs/uat/05-eval-harness.png)

## How it was tested

- **Unit, integration, and 48-case eval suite (`npm test`):** 13 Vitest suites validating all 5 presets, AMP/1.0-draft JSON output, exact `[start, end]` violation slicing, safe-negation and budget-ceiling true-negative controls, all 10 Action Bank QA guards + auto-repair invariant, Digital Twin retrieval lift + out-of-stock suppression, Shapley citation conservation (`< 0.01 pp`), and 48/48 eval pass rate.
- **Strict TypeScript production build (`npm run build`):** `tsc -b && vite build` with `strict`, `noUnusedLocals`, and `noUnusedParameters` passing with zero errors.
- **Live HTTP CLI verification (`npm run audit:live`):** Reproduces the live `llms.txt` 308 -> `root.azoma.ai` (`NO_DNS`), `/agents/shopify-soph` Instacart Clementine title/H2 collision, `/agents/google-ai-mode` Google Gemini title collision, and empty `/changelog` directly against `https://www.azoma.ai`.
- **Live-URL end-to-end browser UAT:** Driven against `https://roboht.github.io/shelf-proof/` across all 6 tabs, live preset switching, interactive preflight edits, custom AI answer verification, Action Bank Auto-Repair + Digital Twin simulation, interactive Citation Drift sliders, 48-case eval filtering, and archived receipt screenshot inspection. Screenshots are saved in [`docs/uat/`](docs/uat/).

## Local development

```bash
npm install
npm test
npm run audit:live
npm run dev
```
