# SpendLens — Build Log

This document tracks my six-day development journey building SpendLens, an LLM Cost Intelligence and Optimization Platform. It records the work completed, lessons learned, challenges, and next steps for each development day.

## Day 1 — 2026-12-11

**Hours worked:** 4

**Shipped today:** Started the SpendLens project and established its technical foundation. Set up Next.js, TypeScript, Tailwind CSS, and the initial project structure. Defined the main requirements, including workload management, model pricing, cost calculation, and optimization.

**Learned:** Understood how to structure a full-stack Next.js application and organize its components, libraries, and project requirements.

**Stuck on:** Deciding how to organize model pricing information and calculate costs accurately across different LLM providers.

**Tomorrow:** Research LLM providers, API pricing, available models, and workload requirements.

## Day 2 — 2026-12-12

**Hours worked:** 4

**Shipped today:** Researched different LLM providers, their available API models, and token-based pricing structures. Studied how input tokens, output tokens, and monthly request volumes affect API costs. Explored workload scenarios and optimization techniques such as model downgrade, prompt caching, batch processing, model routing, and committed capacity.

**Learned:** Understood how LLM API pricing differs across providers and how token usage, model selection, and workload requirements affect monthly spending.

**Stuck on:** Comparing pricing across providers and deciding how to represent different workload types, model tiers, and quality requirements consistently.

**Tomorrow:** Finalize workload inputs and model pricing data, then start implementing the cost calculation engine.

## Day 3 — 2026-12-13

**Hours worked:** 5
**Shipped today:** Developed the core cost calculation and optimization logic. Implemented Gemini-powered natural-language workload extraction, structured output validation using Zod, and a review process for extracted information. Connected workload data to cost analysis and optimization recommendations. Added API rate limiting and daily Gemini budget controls.

**Learned:** Understood how AI-based extraction and deterministic calculations work together. Learned how model pricing, token usage, and optimization strategies affect estimated costs.

**Stuck on:** Handling incomplete workload information, unknown model prices, and ensuring optimization calculations produce reliable savings estimates.

**Tomorrow:** Improve data persistence, report management, and API reliability.

## Day 4 — 2026-12-14

**Hours worked:** 8

**Shipped today:** Integrated Supabase PostgreSQL for report persistence and implemented server-side report recalculation. Added Gmail SMTP email delivery using Nodemailer, public report sharing, sanitized report data, and dynamic Open Graph previews. Improved database-backed rate limiting and Gemini budget reservation and reconciliation. Worked on GitHub Actions CI checks.

**Learned:** Understood database persistence, server-side validation, secure public report sharing, email delivery, and automated testing workflows.

**Stuck on:** Handling email delivery failures, maintaining reliable database operations, and managing locally stored workspace data alongside server-persisted reports.

**Tomorrow:** Improve the application interface, test workload workflows, and prepare for deployment verification.

## Day 5 — 2026-12-15

**Hours worked:** 5

**Shipped today:** Redesigned the SpendLens interface and improved navigation, workload management, manual workload creation, Gemini extraction, analysis, and report pages. Audited workload intake against project requirements and improved task types, quality requirements, model selection, multi-workload support, and draft persistence. Automated verification passed: lint, typecheck, 101 tests, and production build. Recorded a project walkthrough and expanded the technical architecture documentation.

**Learned:** Understood the importance of connecting frontend workflows with backend functionality, validating real user inputs, and documenting architecture, security, and scalability decisions.

**Stuck on:** Completing browser-based testing, checking responsive layouts, and verifying the latest changes on the live Vercel deployment. Browser automation was blocked by a Chrome debugging configuration issue.

**Tomorrow:** Complete the final documentation review, push the remaining changes, redeploy on Vercel, and perform end-to-end testing.
