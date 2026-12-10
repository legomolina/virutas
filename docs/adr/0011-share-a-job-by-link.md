# Share the Cut Optimizer's Job by link

A woodworker often works out a Job on one device and needs it on another, or wants to send it to someone else, and the site has no backend or accounts (ADR 0002, ADR 0005). The Job is now shared as a Job Link (`GLOSSARY.md`): a link to the Cut Optimizer that holds the whole Job, so opening it opens that same Job. This amends ADR 0010, where the saved Job was the only Job that could come into the Cut Optimizer. Decided in a grilling session on 2026-12-10 (#255).

## Decision

- **The saved Job document, in one query parameter.** The link is `/cut-optimizer?job=<data>`, where the data is the same versioned `JobDocument` that ADR 0010 saves in the browser, as JSON, compressed with `deflate-raw` and written in base64url. It is read by the same reader, field by field, and a later format migrates it like a saved Job does. Links already sent cannot be updated, so the reader keeps reading every earlier version.
- **Every job setting in effect, not only the changed ones.** A saved Job leaves unchanged job settings to follow the defaults in Settings (ADR 0010). A Job Link instead writes every job setting in effect as if changed in the Job. Otherwise, whoever opens it would get their own Kerf, Trim, Minimum Offcut Length or Minimum Offcut Width and a different Cutting Plan.
- **Read before the page opens.** `DecompressionStream` is asynchronous and the Job is read synchronously when the Cut Optimizer opens (ADR 0010), so a route resolver decodes the link first. This needs no new dependency.
- **Opening a link is a navigation: it replaces the Job in progress.** When the Job in progress has entries, the page opens on that Job and asks to confirm, the same way New Job and changing the Cutting Type do. Cancelling keeps that Job, with no further message. Once the woodworker confirms, or when there was nothing to lose, the Job Link's Job becomes the Job in progress and is saved. The live region says the shared Job opened. When the shared Job had an up-to-date Cutting Plan, the plan is generated again, as on restore.
- **The parameter is removed from the address afterwards** (`replaceUrl`), whatever the outcome. A reload or Back then keeps the edits made since, instead of applying the link again.
- **Only the Job, never Settings.** Opening a Job Link does not change the "Cutting Type used last", the Strategy remembered per Cutting Type, the Unit System or anything else in Settings. Lengths are converted to the current Unit System, as for a restored Job (#244).
- **An unreadable link keeps the Job in progress.** When the data cannot be decoded, is not JSON, or has an unknown `version` or Cutting Type, the woodworker is told that the link could not be opened. When only some fields are invalid, those fields are dropped and the rest opens, as for a saved Job.
- **Works offline.** The link is read in the browser, so a Job Link opens without a connection once the app is cached (ADR 0006).
- **Shared with the Web Share API, or copied.** A Share action in the Cut Optimizer uses the device's share sheet when the browser offers one, and otherwise copies the Job Link to the clipboard and says so. It is available whenever the Job has entries, including entries with errors.
- **No size limit.** The compressed Job is small compared with what browsers and messaging apps accept, so the link is not capped.

## Considered Options

- **The URL fragment (`#job=…`)**: it never reaches the server, but the router and the static host handle query parameters more simply. A Job holds nothing secret.
- **One readable parameter per field**: legible, but long and a second format to version beside the saved document.
- **A synchronous compression library (lz-string)**: the Job could be read where it is read today, but this adds a dependency and ties the link format to it.
- **Only the changed job settings, as saved**: smaller, but the same link could give two woodworkers different Cutting Plans.
- **Replacing without asking**: simplest, but a link tapped in a messaging app would silently lose a Job in progress, with no way back.
