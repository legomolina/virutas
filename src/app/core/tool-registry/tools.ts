import type { ToolEntry } from './tool-entry';

/**
 * The Tool registry: the one place a Tool is declared. The router, the home
 * page, the shell's navigation, the settings page (through `TOOL_REGISTRY`)
 * and the e2e accessibility audit read it, so adding a
 * Tool means adding its entry here (plus its `tools.<toolName>.*` name and
 * description in the app-wide translation files, and its illustration for the
 * home page), then running `pnpm sitemap` so search engines find it.
 *
 * ```ts
 * {
 *   path: 'unit-converter',
 *   nameKey: 'tools.unitConverter.name',
 *   descriptionKey: 'tools.unitConverter.description',
 *   loadRoutes: () => import('../../tools/unit-converter/unit-converter.routes'),
 *   loadIllustration: async () =>
 *     (await import('../../tools/unit-converter/components/…')).UnitConverterIllustration,
 * }
 * ```
 */
export const TOOLS: readonly ToolEntry[] = [
  {
    path: 'unit-converter',
    nameKey: 'tools.unitConverter.name',
    descriptionKey: 'tools.unitConverter.description',
    loadRoutes: async () => import('../../tools/unit-converter/unit-converter.routes'),
    loadIllustration: async () =>
      (
        await import('../../tools/unit-converter/components/unit-converter-illustration/unit-converter-illustration')
      ).UnitConverterIllustration,
  },
  {
    path: 'bevel-fence-calculator',
    nameKey: 'tools.bevelFenceCalculator.name',
    descriptionKey: 'tools.bevelFenceCalculator.description',
    loadRoutes: async () =>
      import('../../tools/bevel-fence-calculator/bevel-fence-calculator.routes'),
    loadIllustration: async () =>
      (
        await import('../../tools/bevel-fence-calculator/components/bevel-fence-calculator-illustration/bevel-fence-calculator-illustration')
      ).BevelFenceCalculatorIllustration,
  },
  {
    path: 'cut-optimizer',
    nameKey: 'tools.cutOptimizer.name',
    descriptionKey: 'tools.cutOptimizer.description',
    loadRoutes: async () => import('../../tools/cut-optimizer/cut-optimizer.routes'),
    loadIllustration: async () =>
      (
        await import('../../tools/cut-optimizer/components/cut-optimizer-illustration/cut-optimizer-illustration')
      ).CutOptimizerIllustration,
    loadSettingsSection: async () =>
      (await import('../../tools/cut-optimizer/cut-optimizer-settings')).CutOptimizerSettings,
  },
  {
    path: 'polygon-calculator',
    nameKey: 'tools.polygonCalculator.name',
    descriptionKey: 'tools.polygonCalculator.description',
    loadRoutes: async () => import('../../tools/polygon-calculator/polygon-calculator.routes'),
    loadIllustration: async () =>
      (
        await import('../../tools/polygon-calculator/components/polygon-calculator-illustration/polygon-calculator-illustration')
      ).PolygonCalculatorIllustration,
  },
];
