---
name: provider-check
description: Verify external capabilities, limitations and integration behavior before recommending, implementing or reviewing a provider-dependent change.
---
Start when a decision depends on an external service, model, SDK or browser API. Apply this before promising a feature, declaring it unavailable, proposing a workaround or dispatching product work. Skip unrelated local styling and routine use of an unchanged, verified path.

1. Identify the exact outcome and inspect the current integration. Check current official documentation for the relevant product, model and endpoint. Look at adjacent methods, flags and defaults, especially before proposing extra processing or spend. Check release notes if behavior changed. Never infer a provider-wide limit from one client or endpoint.
2. Record the direct source link, decisive option or limitation, and what remains unknown in the answer or handoff. Distinguish documented support, installed SDK behavior and observed live results. If docs are silent or contradictory, state the gap and pick a reversible test. Do not invent response fields, pricing, timing units or historical support.
3. For implementation, check the locked SDK version against the installed code. Inspect the serialized request and exercise the actual response reader with an intercepted transport. Test the documented wire format, fragmented input, absent optional data and failure. A mock returning already parsed objects skips the boundary most likely to fail.
4. Review the evidence before release. Confirm the user journey and relevant performance, privacy and cost constraints. Label fixtures as simulated. Only claim live behavior after observing it under current authorization. Never submit an extra paid request to resolve an uncertain result.

Reuse current evidence within a batch. Recheck after a version change, new API requirement, unexpected failure or stale source. Keep a single concise note with the decision rather than copying reference manuals into the repository.
