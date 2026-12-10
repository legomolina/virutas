# Roadmap

What we plan to build next, in order. It holds ideas that are not issues yet: when an item is picked up, it becomes a GitHub issue (see `docs/agents/issue-tracker.md`), which links back here, and the item is removed from this file once its issue is closed.

Terms follow `GLOSSARY.md`. Items marked **needs a decision** change something an ADR or the glossary settles today, so they start with a new ADR (or an update to the glossary), not with code.

## Next

### 4. Import and export the Cut List as CSV

Paste or load a Cut List from a spreadsheet or a 3D modelling program, and export it back.

In progress: #265.

## Later

### New Tools

Each is one Tool, independent of the others; pick by interest.

- **Board volume calculator**: volume (board feet or m³) and price of a set of Parts, in the woodworker's Unit System.
- **Polygon angles**: the mitre and bevel angles for frames and boxes with N sides, including sloped sides. Related to the Bevel Fence Calculator.
- **Even spacing**: spread N pieces (balusters, shelves, box-joint fingers) evenly along a length.
- **Wood movement**: how much a board moves across its width for a species and a change in moisture.
- **Cutting speed**: the RPM for a bit or cutter by its diameter and the material.

## Someday

### Projects synced to the cloud

Projects that group Jobs and Parts, saved in the browser first and later synced to a backend (for example Supabase) through an account, so they follow the woodworker across devices.

**Needs a decision.** It is large: it adds a backend, accounts and sync to a site that today is static (ADR 0002) and local-first (ADR 0005), and "Project" is a term the glossary currently avoids. The Job kept in the browser (ADR 0010) and shared by link (ADR 0011) is its building block.
