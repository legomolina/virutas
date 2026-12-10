import type { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { resolveJobLink } from './job-link.resolver';

const routes: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('cut-optimizer')],
    resolve: resolveJobLink,
    loadComponent: async () => import('./cut-optimizer.page'),
  },
];

export default routes;
