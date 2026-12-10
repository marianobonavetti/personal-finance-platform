import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ApiClient } from './api/api-client.js';
import { App } from './app/App.js';
import { config } from './config.js';
import './styles.css';

registerSW({ immediate: true });

const root = document.getElementById('root');
if (!root) {
  throw new Error('Root element #root not found');
}

createRoot(root).render(
  <StrictMode>
    <App api={new ApiClient(config.apiUrl)} />
  </StrictMode>,
);
