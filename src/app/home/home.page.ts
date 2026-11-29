import { NgComponentOutlet } from '@angular/common';
import type { Type } from '@angular/core';
import { Component, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ToolEntry } from '../core/tool-registry/tool-entry';
import { TOOL_REGISTRY } from '../core/tool-registry/tool-registry';
import { Icon } from '../shared/ui/icon/icon';

/**
 * Every Tool's illustration, by the Tool's path. One that fails to load is
 * left out: its card keeps the empty space and the rest of the page works.
 */
async function loadIllustrations(
  tools: readonly ToolEntry[],
): Promise<ReadonlyMap<string, Type<unknown>>> {
  const loaded = await Promise.allSettled(
    tools.map(async (tool) => [tool.path, await tool.loadIllustration()] as const),
  );
  return new Map(loaded.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])));
}

/** The landing page: every registered Tool, each linking to its own page. */
@Component({
  selector: 'wt-home-page',
  imports: [Icon, NgComponentOutlet, RouterLink, TranslocoPipe],
  templateUrl: './home.page.html',
  styleUrl: './home.page.css',
})
export default class HomePage {
  protected readonly tools = inject(TOOL_REGISTRY);

  /** Loaded once the page opens; each card reserves its illustration's space until then. */
  protected readonly illustrations = resource({
    loader: async () => loadIllustrations(this.tools),
    defaultValue: new Map<string, Type<unknown>>(),
  });
}
