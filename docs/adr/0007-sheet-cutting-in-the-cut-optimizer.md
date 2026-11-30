# Sheet cutting is a Cutting Type of the Cut Optimizer, guillotine only

The Cut Optimizer started with linear optimization only (boards and battens). Sheet goods (plywood, MDF, melamine) are added as a second **Cutting Type**, Sheet, of the same Tool. The Tool does not get a sibling Tool for them. Every Cut in a Sheet Cutting Plan runs from edge to edge of the piece it divides (guillotine cuts), because the woodworkers Virutas is for cut sheets on a table saw or with a track saw, not on a CNC. Decided in a grilling session on 2026-11-30 (#197).

## Decision

- **One Tool, two Cutting Types.** The Cut Optimizer keeps one page at `/cut-optimizer`. A selector chooses Linear or Sheet. Both share the Job flow, Kerf, Trim, Strategies, the worker and the Cutting Plan's shape (Stock used, Offcuts, Waste, Unplaced Parts).
- **Guillotine only, any number of stages.** A Sheet Cutting Plan may divide a piece, then the pieces it yields, and so on, with no limit. Plans that limit the stages (for example rip full-length strips first, then crosscut) are a future Strategy, not a separate engine.
- **Changing the Cutting Type starts a new Job.** A Linear Job has no Widths and a Sheet Job needs them, so the two are not converted into each other. When the Job has any Stock or Cut List entry typed, the woodworker confirms first. The new Job starts from the new Cutting Type's defaults.
- **Defaults per Cutting Type.** The last Cutting Type chosen is saved as a Cut Optimizer default. Kerf, Trim and Minimum Offcut Length each have a default per Cutting Type, because the two usually mean different saws. Minimum Offcut Width exists only for Sheet.
- **Parts may turn unless they Follow Grain.** A Part that does not Follow Grain may be turned a quarter turn. The Stock has no grain setting: its Length is defined as the measurement along its grain.
- **Deterministic heuristic, same budget as Linear.** Guillotine packing with rotation is NP-hard, so the engine uses a heuristic. The same input always gives the same Cutting Plan, in well under 500 ms for about 100 Parts. A longer "keep improving" search is left for later.

## Considered Options

- **A separate Tool for sheet goods**: simpler pages, but it duplicates the Job flow, the settings, the worker and the Cutting Plan view for what woodworkers see as the same task.
- **Free (non-guillotine) nesting**: packs tighter, but gives plans that cannot be cut with a straight pass of a table saw or track saw.
- **A fixed number of stages (2 or 3)**: easier to follow at the saw, but always wastes more. It fits better as a Strategy the woodworker chooses.
- **Keeping both Cutting Types' Jobs while the page is open, or one Job with a Width that Linear ignores**: no confirmation needed, but half-valid Cut Lists and plans generated for the wrong Cutting Type would be possible.
- **Shared defaults for both Cutting Types**: fewer Settings, but changing the Kerf for the table saw would change it for the mitre saw too.

## Consequences

- The Cutting Plan gains a **Cut Sequence** per Stock (the order of its Cuts). The Sheet engine must return the cuts, not only where the Parts are, so the plan can be followed at the saw.
- `shared/measurement` must show areas (m², ft²), for the Sheet totals.
- The saved Settings document needs a migration to move the existing Cut Optimizer defaults under Linear (ADR 0005).
