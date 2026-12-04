import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import '@atlaskit/css-reset';
import './base.css';

/** Mount a surface's root component, following the Jira light/dark theme. */
export function mount(App) {
  view.theme.enable();
  createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
