import { HttpInterceptorFn, provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, Routes } from '@angular/router';
import { API_ORIGIN } from './app/core/api_config';
import { PosStandaloneApp } from './app/pos/pos.app';
import { POS_ROUTES } from './app/pos/pos.routes';

const posCredentialsInterceptor: HttpInterceptorFn = (req, next) => {
  const isBackendRequest =
    req.url.startsWith('/api/') ||
    (API_ORIGIN !== '' && req.url.startsWith(`${API_ORIGIN}/`));

  if (!isBackendRequest || req.withCredentials) {
    return next(req);
  }
  return next(req.clone({ withCredentials: true }));
};

const STANDALONE_POS_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'pos/start' },
  { path: 'pos', children: POS_ROUTES },
  { path: '**', redirectTo: 'pos/start' },
];

bootstrapApplication(PosStandaloneApp, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(STANDALONE_POS_ROUTES),
    provideHttpClient(withFetch(), withInterceptors([posCredentialsInterceptor])),
  ],
}).catch((err) => console.error(err));
