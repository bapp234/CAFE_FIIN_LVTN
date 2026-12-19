import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { setFiinBuildTarget } from './app/core/api_config';

setFiinBuildTarget('combined');

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
