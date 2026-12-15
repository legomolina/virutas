import type { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';

const routes: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('polygon-calculator')],
    loadComponent: async () => import('./polygon-calculator.page'),
  },
];

export default routes;
