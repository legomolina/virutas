# Virutas

Client-side calculators and utilities for hobbyist and small-shop woodworkers who work with store-bought boards and sheet goods.

## Language

### Tools

**Tool**:
A standalone calculator or utility that solves one woodworking task and lives on its own page.
_Avoid_: App, module, feature, widget
_Spanish_: Herramienta

**Job**:
The woodworking task the woodworker is working out right now in a Tool, and the values entered for it (such as the Stock, Cut List and Kerf of a Cutting Plan). It is kept in the browser until the woodworker starts a new Job; Settings are what carries over from one Job to the next.
_Avoid_: Project, session, work, using "job" for Settings
_Spanish_: Trabajo

**Job Link**:
A link that holds a whole Job, so opening it on any device opens that same Job in place of the one in progress there. It carries only the Job, with every job setting it uses, and opening it never changes the Settings of whoever opens it.
_Avoid_: Share URL, permalink, shared project
_Spanish_: Enlace del trabajo

**Unit Converter**:
The tool that converts a measurement between units and unit systems.
_Avoid_: Unit calculator, converter
_Spanish_: Conversor de unidades

**Cut Optimizer**:
The tool that plans how to cut the required pieces out of the available stock while minimizing waste. It does linear optimization, where Stock and Parts have a Length only (boards, battens), and two-dimensional optimization, where they have a Length and a Width (sheet goods). In two-dimensional optimization every Cut runs from edge to edge of the piece being cut, so any Cutting Plan can be made on a table saw or with a track saw.
_Avoid_: Cut list optimizer, nesting tool
_Spanish_: Optimizador de cortes

**Bevel Fence Calculator**:
The tool that tells where to set the Fence for a Bevel Cut so that a Part ends up with the wanted length on its Long Face or its Short Face.
_Avoid_: Miter calculator, angle calculator, fence calculator
_Spanish_: Calculadora de guía paralela para bisel

**Polygon Calculator**:
The tool that works out the Mitre Angle or Bevel Angle, and the size of each Segment, for a figure made of identical Segments joined end to end: a closed polygon (a frame, a box, a segmented ring) or part of one (an arch).
_Avoid_: Angle calculator, polygon angles, segment calculator, mitre calculator
_Spanish_: Calculadora de polígonos

### Measurement

**Unit System**:
A family of units for expressing measurements: either Metric or Imperial.
_Avoid_: Measurement system, standard
_Spanish_: Sistema de medida

**Metric**:
The unit system based on millimetres, centimetres and metres.
_Avoid_: SI, decimal
_Spanish_: Métrico

**Imperial**:
The unit system based on inches and feet, where lengths are commonly written with fractional inches (`3 1/2"`) or in feet and inches (`6' 4 1/4"`).
_Avoid_: US customary, English units
_Spanish_: Imperial

### Settings

**Settings**:
The woodworker's preferences that outlast a single Job and a single visit: the global ones (preferred Unit System, Imperial precision, language, Theme) and each Tool's defaults, such as the Kerf a new Cutting Plan starts from. Only the values the woodworker chose are kept; the rest follow the browser or the Unit System. Not the values of the Job in progress.
_Avoid_: Preferences, config, options, using "settings" for the values of the current Job
_Spanish_: Ajustes

**Theme**:
The colour scheme the site is shown in: System (follows the device's light or dark preference), Light or Dark. System is the default.
_Avoid_: Mode, appearance, colour scheme, skin
_Spanish_: Tema (System: Sistema, Light: Claro, Dark: Oscuro)

### The site

**Install**:
To add Virutas to the woodworker's device so it opens in its own window, like any other app, and works without a connection.
_Avoid_: PWA, download, add to home screen (except when quoting the browser's own wording)
_Spanish_: Instalar

### Cut Optimizer

**Cutting Type**:
Whether a Job cuts Stock that has a Length only (Linear: boards and battens) or a Length and a Width (Sheet: sheet goods). Each Job has exactly one; changing it starts a new Job.
_Avoid_: Mode, 1D/2D, dimension, cut type
_Spanish_: Tipo de despiece (Linear: Lineal, Sheet: Tableros)

**Cut List**:
The Parts required for a Job, each with its length, quantity and optional name.
_Avoid_: Parts list, bill of materials, using "cut list" for the result
_Spanish_: Lista de piezas

**Cutting Plan**:
The result of an optimization: which Parts come out of each Stock and in what order, plus the resulting Offcuts, Waste and Unplaced Parts.
_Avoid_: Cut list, layout, solution, result
_Spanish_: Plan de corte

**Strategy**:
An optimization criterion the Cut Optimizer can use to build a Cutting Plan, such as using the fewest Stock.
_Avoid_: Optimizer, algorithm, mode
_Spanish_: Estrategia

**Fewest Stock**:
The Strategy that uses as few Stock as possible, counting first the Stock to buy, then as little of their Length (or area, in a Sheet Job) as possible.
_Avoid_: Least waste, least material, using "fewest Stock" for the plan's totals
_Spanish_: Menos material

**Largest Offcut**:
The Strategy that, among the Cutting Plans with the fewest Stock (counted, not measured), keeps the single largest Offcut: the longest in a Linear Job, the largest in area in a Sheet Job.
_Avoid_: Most offcut, most leftover, more remnant
_Spanish_: Retal más grande

**Simplest Cutting**:
The Strategy for Sheet Jobs whose Cutting Plans are easiest to follow at the saw: each Stock is cut into Strips, each Strip is cut across into pieces, and each piece takes at most one more Cut to free its Part. It may use more Stock than Fewest Stock to stay that simple.
_Avoid_: Fewest cuts, straight cuts, staged cutting
_Spanish_: Corte más sencillo

**Follows Grain**:
Said of a Part in a Sheet Job that must keep its Length along the Length of the Stock. A Part that does not follow grain may be turned a quarter turn to fit better.
_Avoid_: Locked, fixed orientation, no rotation
_Spanish_: Sigue la veta

**Unplaced Part**:
A Part that could not be fitted into any available Stock and is reported to the user as missing from the Cutting Plan.
_Avoid_: Failed part, leftover part, error
_Spanish_: Pieza sin colocar

**Stock**:
Material available to be cut, either bought in a standard size or left over in the shop: a board or batten (a Length only) or a sheet of plywood, MDF or melamine (a Length and a Width).
_Avoid_: Board, bar, material, lumber, sheet, panel
_Spanish_: Material

**Part**:
A piece of a required length that must be obtained by cutting Stock.
_Avoid_: Piece, cut, component
_Spanish_: Pieza

**Length**:
The measurement of a Stock or Part along its grain. For material with no grain, such as MDF, the longer of its two measurements.
_Avoid_: Long side, height
_Spanish_: Longitud

**Width**:
The measurement of a Stock or Part across its Length. Only Stock and Parts in two-dimensional optimization have one.
_Avoid_: Breadth, short side, depth
_Spanish_: Anchura

**Cut**:
A single pass of the saw through a Stock.
_Avoid_: Using "cut" to mean a Part
_Spanish_: Corte

**Cut Sequence**:
The order in which the Cuts of one Stock are made in a Cutting Plan, each Cut running from edge to edge of the piece it divides.
_Avoid_: Cut order, steps, cutting instructions
_Spanish_: Secuencia de corte

**Strip**:
A long piece cut from edge to edge of a Stock, after Trim, in a Sheet Job, either along its Length or across it, to be cut further into Parts.
_Avoid_: Rip, band, row, column
_Spanish_: Tira

**Kerf**:
The width of material removed and lost in every Cut.
_Avoid_: Blade thickness, saw width
_Spanish_: Grosor de corte

**Trim**:
The amount removed from each end of a Stock (and, for a Stock with a Width, from each of its four edges) before placing Parts, to discard damaged or out-of-square edges.
_Avoid_: Margin, allowance, end cut
_Spanish_: Saneado

**Minimum Offcut Length**:
The user-defined threshold that decides whether a leftover of a Stock is long enough to keep. In a Sheet Job the longer side of a leftover is compared with it.
_Avoid_: Minimum reusable length, scrap threshold
_Spanish_: Longitud mínima de retal

**Minimum Offcut Width**:
In a Sheet Job, the user-defined threshold the shorter side of a leftover is compared with to decide whether it is wide enough to keep.
_Avoid_: Minimum reusable width, scrap threshold
_Spanish_: Anchura mínima de retal

**Offcut**:
A leftover of a Stock that is at least the Minimum Offcut Length (and, in a Sheet Job, at least the Minimum Offcut Width), kept for future work.
_Avoid_: Remnant, scrap, leftover
_Spanish_: Retal

**Waste**:
Material that cannot be reused: leftovers that are not Offcuts, Trim, and Kerf.
_Avoid_: Scrap, loss
_Spanish_: Desperdicio

### Bevel Fence Calculator

**Bevel Cut**:
A Cut made with the blade tilted away from vertical, seen from the front of the saw, so that the end of a Part is not square to its faces.
_Avoid_: Miter, angled cut, slanted cut
_Spanish_: Corte a bisel

**Bevel Angle**:
The tilt of the blade from vertical, as read on the saw's bevel scale: 0° is an upright blade (a square Cut).
_Avoid_: Cut angle, saw angle, angle from the table
_Spanish_: Ángulo de bisel

**Thickness**:
The height of a Part, measured across the face the blade tilts through.
_Avoid_: Height, depth, width
_Spanish_: Grosor

**Long Face**:
The longer of the two faces of a bevelled Part: the one away from the table.
_Avoid_: Top face, long side, outer face
_Spanish_: Cara larga

**Short Face**:
The shorter of the two faces of a bevelled Part: the one resting on the table. It is `Thickness × tan(Bevel Angle)` shorter than the Long Face.
_Avoid_: Bottom face, short side, inner face
_Spanish_: Cara corta

**Fence**:
The guide the Part is pushed against, on the side of the blade the Part stays on.
_Avoid_: Stop, stop block, rip fence
_Spanish_: Guía paralela

**Fence Position**:
The distance from the blade, where it meets the table, to the Fence, read on the saw's ruler. The ruler's zero is the blade at a Bevel Angle of 0°, on the face towards the Part, and the blade is taken to meet the table at that same zero at every Bevel Angle. So Kerf does not change the Fence Position.
_Avoid_: Fence distance, fence setting
_Spanish_: Posición de la guía paralela

### Polygon Calculator

**Mitre Cut**:
A Cut made with the blade turned in the plane of the table, seen from above, so that the end of a Part is not square to its edges. Unlike a Bevel Cut, the blade stays upright.
_Avoid_: Angled cut, using "mitre" for a Bevel Cut
_Spanish_: Corte a inglete

**Mitre Angle**:
The turn of the saw from square, as read on its mitre scale: 0° is a square Cut.
_Avoid_: Cut angle, angle from the edge
_Spanish_: Ángulo de inglete

**Segment**:
One of the identical Parts that, joined end to end, make up a figure in the Polygon Calculator.
_Avoid_: Side, piece, stave
_Spanish_: Segmento

**Arc Angle**:
The total angle the Segments of a figure turn through, end to end: 360° for a closed figure, less for a partial one such as an arch.
_Avoid_: Sweep, span, total angle
_Spanish_: Ángulo de arco

**Assembly**:
How the Segments of a figure stand: Flat, lying in one plane and joined by Mitre Cuts (a frame, a segmented ring), or Upright, standing as the walls of the figure and joined by Bevel Cuts (a box).
_Avoid_: Orientation, mode, layout
_Spanish_: Montaje (Flat: Tumbado, Upright: De pie)

**Finished Shape**:
What the figure is once made: the Polygon the Segments form, measured on it, or a Circle cut or turned out of it, so the Segments must hold that Circle between their Outer and Inner Lengths.
_Avoid_: Mode, target, result
_Spanish_: Forma final (Polygon: Polígono, Circle: Círculo)

**Outer Length**:
The length of the longer side of a Segment, on the outside of the figure.
_Avoid_: Long face, long side, long point
_Spanish_: Longitud exterior

**Inner Length**:
The length of the shorter side of a Segment, on the inside of the figure.
_Avoid_: Short face, short side, short point
_Spanish_: Longitud interior
