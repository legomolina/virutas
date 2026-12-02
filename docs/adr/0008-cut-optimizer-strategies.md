# Cut Optimizer Strategies: Fewest Stock, Largest Offcut and Simplest Cutting

The Cut Optimizer had one Strategy, Fewest Stock. It gains two: **Largest Offcut**, for both Cutting Types, and **Simplest Cutting**, for Sheet only. There is no "least waste" Strategy. Every Strategy keeps the same rules before its own criterion. Decided in a grilling session on 2026-12-01 (#214).

## Decision

- **Rules every Strategy keeps first.** Every Strategy places every Part that can be placed, uses the Stock on hand before the Stock to buy, gives the same Cutting Plan for the same input, and stays within the budget of ADR 0007 (well under 500 ms for about 100 Parts). A Strategy only changes what comes after these rules.
- **Largest Offcut never uses more Stock.** Among the plans with the fewest Stock (counted: Stock to buy, then Stock used), it keeps the single largest Offcut: the longest in Linear, the largest in area in Sheet. One large Offcut is what a woodworker can reuse, more than the same area in several small pieces.
- **Simplest Cutting has three stages and may use more Stock.** Each Stock is cut into Strips from edge to edge. Each Strip is cut across into pieces. Each piece holds one Part and takes at most one more Cut to free it, when the Part is narrower than the Strip; Parts are never stacked in a piece. The Strips of one Stock all run the same way, along or across, whichever is better for that Stock, and a Part that Follows Grain still keeps its Length along the grain. Among those plans it uses the fewest Stock, then the fewest Cuts, then breaks ties as Fewest Stock does. Its Cut Sequence goes stage by stage, with Cuts at the same measurement together, so the guide moves as little as possible. It is the "fixed number of stages" left as a future Strategy in ADR 0007.
- **Strategies per Cutting Type.** Linear offers Fewest Stock and Largest Offcut. Sheet offers all three. A Linear Job cuts only across its Stock, so stages mean nothing there.
- **The Strategy is chosen and remembered.** The woodworker chooses it with the Strategy selector in each Job. The one chosen last is saved as a Cut Optimizer default for each Cutting Type. It is a default, not the Job in progress (ADR 0005): like the last Cutting Type chosen (ADR 0007), it is how this woodworker usually cuts, so picking it again in every Job would only get in the way. Until the woodworker chooses one, the default is Fewest Stock, and, as with every Setting, it is not saved.

## Considered Options

- **A "least waste" Strategy**: Waste is the Stock used minus the Parts and the Offcuts. With the same Stock, minimizing Waste is the same as keeping the most Offcut area, which is close to what Fewest Stock and Largest Offcut already do. With more Stock allowed, it would buy sheets only to turn scraps into Offcuts. Either way it adds no Strategy worth choosing.
- **"Fewest Cuts", counting Cuts**: a plan with deeply nested Cuts can have fewer Cuts than a plan made of Strips, yet be harder to follow at the saw. What woodworkers want is the simple shape, so Cuts are only a tie-break inside it.
- **Exactly two stages (Strips, then Cuts across)**: every Part in a Strip would need the Strip's exact Width, which wastes too much. One freeing Cut per piece keeps the plan simple and much less wasteful.
- **Strips always along the Length**: simpler to explain, but some Cut Lists need a whole extra sheet when the Strips cannot run across.
- **Largest Offcut by total Offcut area**: it rewards several narrow, hard-to-use pieces over one useful one.
- **Generating every Strategy and comparing the plans side by side**: more useful for deciding, but it triples the work for each generation and needs a new view. It is left for later.

## Consequences

- The Strategies are no longer one list shared by both Cutting Types: each Cutting Type has its own, and the Strategy selector lists those of the Job's Cutting Type.
- Simplest Cutting is a Strategy of the Sheet engine, not a separate engine (ADR 0007), but it must build plans in the three-stage shape and return their Cut Sequence ordered by stage. It cannot reorder the Cuts of a Fewest Stock plan.
- The Settings gain a Strategy default per Cutting Type (ADR 0005).
