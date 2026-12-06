# Icons: Lucide through the `wt-icon` component

Every icon in the app comes from Lucide (https://lucide.dev), so the app has one consistent set instead of hand-drawn SVGs. Decided for #75.

## Decision

- **Package, not copied SVG files.** We depend on `lucide`, Lucide's framework-free package, which exports each icon as plain data: the list of SVG elements that draw it (`import { ArrowRight } from 'lucide'`). The icon data is bundled into the app's own JavaScript, so icons add no request to another origin (the self-hosting rule in ADR 0003 holds) and only the icons we import reach the bundle.
- **One design system component, `wt-icon`** (`shared/ui/icon/`), draws it: `<wt-icon name="arrow-right" size="sm" />`. Templates never import Lucide directly. To add an icon, import it in `icon.ts` and add it to the `LUCIDE_ICONS` map under its Lucide name; the `IconName` union follows from that map. `wt-icon` draws each element with every attribute Lucide gives it, inside an `svg` with Lucide's own attributes (24-unit grid, stroke width 2, round caps and joins), so any Lucide icon draws as on lucide.dev. This follows ADR 0003: a `wt-` element with scoped styles, `size` reflected on the host.
- **Not `@lucide/angular`** (changed for #240). We first used it, which ships each icon as an Angular component (`<svg lucideArrowRight>`). The bundle was fine, since tree-shaking kept the icons we imported, but the package is a single 11 MB file of about 2,000 partially compiled components. Unit tests load packages unbundled (the Angular Vitest builder forces `externalPackages`), so every spec that rendered `wt-icon` compiled all of them, about 3 s per spec file, which made specs time out under a full parallel run. With `lucide` the full unit run went from about 11.7 s to 4.5 s, and the initial bundle shrank from 442 kB to 383 kB.
- **Decorative only.** `wt-icon` always sets `aria-hidden="true"` and is meant to sit next to a visible text label. An icon that must carry meaning alone needs its own issue and an accessible name on the control.
- **Colour through tokens.** The icon strokes (or, for a bundled brand mark, fills) with `currentcolor`, so it follows the text colour of its parent (already a token) in both themes. `wt-icon` sets no colour of its own.

- **Exception: brand icons Lucide does not ship** (amended for #170). Lucide 1.x has no brand icons, so such an icon is a self-hosted SVG bundled in `icon.html` next to the Lucide drawing, filled with `currentColor` and used unchanged from its source. The first is `github`, the GitHub mark from Octicons (`mark-github-24`, MIT). It stays inside `wt-icon`, so it is decorative and sized like the rest, and it adds no request to another origin.

## Considered Options

- **Copying SVG files into the repo** (`lucide-static` or the website): no dependency, but each icon needs a loader or inline template and updates are manual.
- **Icon font or sprite from a CDN**: an external request, against ADR 0003.
- **Keeping inline SVGs**: inconsistent drawing and repeated markup.
