# Security and privacy

- Only public GitHub repositories are supported. Repository identity is parsed and validated; callers cannot supply URLs or hosts for server-side fetches.
- GitHub requests use the fixed API origin, validated owner/repository/branch/blob identifiers, an 8-second timeout, at most one retry for transient transport or 5xx failures, bounded response bodies, concurrency, byte/file/node/evidence budgets, and a bounded analysis response (no retry for rate limits).
- A branch is resolved once. All source reads in one analysis use the resolved commit tree/blob SHA. Source requests verify the path and blob SHA belong to the supplied commit before returning one text file up to 96 KiB.
- Repository source and manifests are untrusted data. The application does not execute repository code, install packages, follow repository URLs, or log source contents/tokens.
- Graph analysis is held only in browser memory. **New analysis** or closing the page removes it. The page URL holds the repository, branch, view, selection and compared refs, so reloading or opening a shared link runs the analysis again. Access tokens are never put in the URL, and a live Laya assessment is never repeated from a link. No database, account or tracking store is configured. Change decisions have a bounded ephemeral server cache described below.
- Without `GITHUB_TOKEN`, all visitors share the deployment's anonymous GitHub REST quota. Rate-limit responses include GitHub's reset time. To raise the limit on the public deployment, configure a least-privilege read-only token in Vercel; never expose it with a `VITE_*` variable. No process-local limiter is presented as a distributed abuse control.
- The centralized budgets cap analysis at 2,500 eligible tree entries, 180 parsed source files, 80 KiB per file, 1 MiB total source/config text, eight blob requests at once, 500 graph nodes, 1,200 edges, 2,000 evidence items, a 3.6 MB response, and 25 seconds of analysis time.
- Vercel function duration, plan, region, and payload limits can change. This app sets a small internal deadline and a 30-second shared-function cap. Check current account and platform settings before changing the cap; the project needs no paid service or database.

## Laya trust boundaries

See [Laya integration](laya-integration.md) for local/remote URL restrictions, service authentication, operator authorization, bounded input/response size, redirect refusal, timeout/no-retry policy, truncation propagation, concentration semantics and mandatory human review. Provider secrets are server-side and model weights run outside the Vercel function. No TypeSafe credentials or paid inference endpoint remain in the runtime.
