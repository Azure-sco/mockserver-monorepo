import { getInitialTheme, applyTheme } from './lib/appearance';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { dashboardLocale, uiText } from './lib/dashboardLocale';
// Upgrades the shared `operation:` filter operator from the built-in
// operationName-member resolver to the real GraphQL body parser. Registered
// here rather than relying on a component import: every search surface shares
// one registry, so making a app-wide operator's behaviour depend on whether
// some component happened to be pulled into the graph means a later change
// (making LogPanel lazy, moving the operation chip) would silently downgrade
// it on other panels with a fully green suite.
import { registerGraphqlOperationField } from './lib/graphqlOperation';

applyTheme(getInitialTheme());
registerGraphqlOperationField();

document.documentElement.lang = dashboardLocale;
document.title = uiText('MockServer Dashboard', 'MockServer 控制台');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
