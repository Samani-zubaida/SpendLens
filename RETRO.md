# SpendLens — Development Retrospective

## 1. The hardest bug you hit, and how you found it: what you suspected, what you tried, what worked.

One of the most challenging engineering tasks in SpendLens was making the cost calculation engine reliable when dealing with extremely small token costs, incomplete pricing information, and multiple optimization strategies.

Initially, the challenge seemed like a normal cost calculation problem: multiply token usage by the corresponding model price and estimate monthly expenditure. However, the engine also needed to compare optimization scenarios involving model downgrades, prompt caching, batch processing, model routing, and committed capacity.

I realized that ordinary JavaScript floating-point arithmetic could introduce precision problems when calculating very small monetary values across large workloads. I addressed this by implementing BigInt-based fixed-point arithmetic using picodollars. This allowed the engine to perform calculations with much better precision before converting values for display.

Another important issue was unknown model pricing. Treating an unavailable price as zero could make a workload appear artificially inexpensive. I changed the handling so that unknown pricing remains unresolved and is represented through `pricingResolved: false`, rather than being silently treated as free.

I also reviewed the assumptions used by optimization strategies, particularly when information required for caching or other optimizations was missing. The engine needed to avoid producing optimistic savings from unsupported assumptions.

I verified the relevant calculation behavior through automated tests, including precision and pricing-resolution cases.

This experience taught me that a financial calculation engine must prioritize correctness over impressive-looking estimates. Explicit uncertainty and conservative assumptions are essential when the output influences infrastructure spending decisions.

## 2. A decision you reversed during the week, and what changed your mind.

An important architectural decision I made was to separate AI-based workload understanding from actual financial calculations.

SpendLens accepts natural-language descriptions of AI workloads. Gemini helps interpret these descriptions and extract structured information such as the provider, model, task type, monthly requests, input tokens, and output tokens.

Initially, using an LLM for both workload interpretation and cost estimation might have appeared simpler. However, I realized that allowing an AI model to calculate financial results would introduce unnecessary uncertainty. The same workload description could potentially produce different estimates, making results harder to reproduce and verify.

I therefore separated the responsibilities.

Gemini handles workload extraction. Zod validates the extracted information against the expected structure, and the user can review and correct the extracted fields before saving. After that, a deterministic TypeScript calculation engine handles the actual cost calculations and optimization comparisons.

This decision also affected how missing information is handled. Instead of allowing the AI to invent values, the application preserves uncertainty and requires appropriate user input or review.

The separation made the architecture easier to reason about and allowed the calculation engine to be tested independently of Gemini.

I learned that adding AI to a product does not mean every operation should be AI-powered. For financial estimates, deterministic and reproducible logic is more appropriate than probabilistic output.

## 3. How your intake prompt evolved: show one input that broke an early version and how you fixed it.

The natural-language workload intake was designed to make SpendLens easier to use. Users should be able to describe an AI workload in ordinary language instead of manually understanding every technical field.

However, natural-language descriptions can be incomplete. For example:

"We use GPT-4o for an e-commerce recommendation system. It handles around 150,000 requests per month, with approximately 1,200 input tokens and 300 output tokens per request. Product context is repeated across many requests."

This description provides useful workload information but does not specify everything required for a complete estimate. It does not provide an exact monthly budget or the percentage of repeated prefix tokens.

An early extraction approach could produce a complete-looking response by guessing missing values. That would be problematic because invented information could flow into the cost calculation and produce misleading estimates.

I improved the extraction instructions to make Gemini distinguish between explicitly provided information, uncertain information, and missing fields. The prompt was refined to request structured fields, avoid inventing values, and leave uncertain information for user review.

I also used Zod validation on the server side to check that the extracted response matched the expected structure. The application presents extracted information for review and correction before the workload is saved and calculated.

This taught me that a good extraction prompt should not simply try to populate every field. It should preserve the meaning of the original input and make uncertainty visible.

## 4. How you used AI coding tools: which ones, for what, what you didn't trust them with, and one time they were wrong and you caught it.

I used ChatGPT and Antigravity as development assistants throughout the SpendLens assignment.

ChatGPT helped me understand unfamiliar concepts, plan implementation phases, investigate architecture decisions, prepare test inputs, and write detailed prompts for development tasks. Antigravity helped me inspect the repository, understand existing implementations, edit application files, run commands, investigate errors, and verify changes.

I used these tools across several areas, including Gemini extraction, Zod validation, BigInt-based calculations, Supabase persistence, report generation, and the dashboard redesign.

However, I did not assume that AI-generated code or explanations were automatically correct. I checked important implementation details against the actual source code, especially financial calculations, API validation, database security, and error handling. I also relied on test results instead of accepting claims that a feature worked.

One example involved optimization calculations. I recognized that missing caching information should not automatically produce assumed caching benefits, and that optimization strategies should not be combined without checking whether their assumptions were compatible. I therefore paid particular attention to the calculation logic and validation tests instead of accepting optimistic savings estimates.

Another example was browser verification. Automated linting, type checking, unit tests, and the production build passed, but browser-based verification was blocked by a Chrome DevTools configuration issue. I did not treat those automated checks as proof that every UI interaction had been manually tested.

These experiences taught me that AI tools can accelerate development, but their output still needs independent technical review. I remain responsible for understanding, testing, and accepting the final implementation.

## 5. Self-rating

| Category | Rating | Reasoning |
|---|---:|---|
| Discipline | 8/10 | I followed the development phases, worked through technical issues, and maintained progress throughout the assignment. |
| Code Quality | 8/10 | I focused on modular architecture, validation, deterministic calculations, error handling, and automated testing. |
| Design Sense | 8/10 | I improved the application from a long single-page experience into a more structured dashboard and workload workflow. |
| Problem-Solving | 9/10 | I investigated challenges involving API integration, workload extraction, calculation accuracy, persistence, and testing rather than relying only on assumptions. |
| Product Thinking | 9/10 | I considered practical user needs such as workload review, understandable savings estimates, pricing uncertainty, and shareable reports. |

These ratings reflect my performance during this assignment. I still have room to improve, particularly in manual browser testing, production monitoring, and evaluating the application under realistic workloads.
