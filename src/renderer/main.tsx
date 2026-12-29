import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { TimesheetApi } from '../shared/api';
import { App } from './App';
import './styles.css';

declare global {
  interface Window {
    api: TimesheetApi;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
