# The Cut Optimizer's Job saved in the browser

The Cut Optimizer's Job lived in memory only (ADR 0005), so a reload, a closed tab or a phone that dropped the browser in the background lost everything typed. Woodworkers fill in a Job at the desk and use its Cutting Plan in the shop, often on another visit. The Job is now saved in the browser and restored when the woodworker comes back, until they start a new Job. This amends the "Settings only" point of ADR 0005. Decided in a grilling session on 2026-12-07 (#245).

## Decision

- **What is saved: the Job as typed, not its result.** The Cutting Type; the Stock and Cut List of that Cutting Type exactly as typed, including blank entries and entries with errors; the job settings changed in the Job, as typed (the others keep following the defaults in Settings); the Strategy; and whether the Job had an up-to-date Cutting Plan. The Cutting Plan is not saved: it is generated again from the Job, which gives the same plan without having to version and validate the engine's output.
- **Restored as it was left.** When the Cut Optimizer opens, the saved Job's Cutting Type wins over the "Cutting Type used last" Setting, which is only the fallback when there is no saved Job. When the Job had an up-to-date Cutting Plan, it is generated again; otherwise the Job comes back without one.
- **Saved on every change.** Browser storage is synchronous and the Job is small, so there is nothing to batch, and nothing is lost if the browser closes abruptly.
- **Its own document, beside Settings.** The Job is not a Setting (`GLOSSARY.md`), so it is kept in a document of its own, behind its own small synchronous `load()` / `save()` seam with a `localStorage` implementation, as Settings are. Resetting Settings does not touch it; New Job empties it.
- **Versioned and validated like Settings.** The document carries a `version`. On load each field is checked, and an invalid one is dropped without affecting the others; an invalid entry is dropped, and an empty list gets one empty entry. A document that cannot be read gives a new Job. The serialised Job is also the building block for sharing a Job by link (roadmap item 2), so a later version is a migration from the earlier one, never a reset.
- **Best effort, and silent.** When storage is unavailable, the Job lives in memory as before, without telling the woodworker.
- **No sync between tabs.** Unlike Settings, a Job saved in one tab is not applied to the others: replacing entries while the woodworker types in them would lose their work. Each tab reads the saved Job when the Cut Optimizer opens, and the last tab to write wins.
- **No consent banner.** The woodworker enters the Job for a service they asked for, so it is strictly necessary storage, exempt from consent on the same grounds as Settings (ADR 0005). The Cut Optimizer says briefly that the Job is kept in this browser.

## Considered Options

- **Saving the Cutting Plan too**: the page could show it without generating, but its shape would have to be versioned and validated, and a plan saved by an older engine could contradict the Job it came from.
- **Saving only the effective job settings**: a Job would stop following its defaults after a visit, which it does within one.
- **Inside the Settings document**: one document to load, but resetting Settings would lose the Job, and the glossary keeps the two apart.
- **Syncing the Job between tabs, as Settings are**: consistent, but a change in one tab would overwrite what is being typed in another.
