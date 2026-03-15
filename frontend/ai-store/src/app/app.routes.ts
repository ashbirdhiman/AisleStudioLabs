import { Routes } from '@angular/router';
import { StoreSetupDashboard } from './component/store-setup-dashboard/store-setup-dashboard';

export const routes: Routes = [
  {
    path: '',
    component: StoreSetupDashboard,
  },
  {
    path: '**',
    redirectTo: '',
  },
];
