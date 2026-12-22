import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Workspace } from './Workspace';
import { ErrorBoundary } from '../components/ErrorBoundary';
import '../styles/app.css';
createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary onFailure={() => window.dispatchEvent(new Event('pagehide'))}><Workspace/></ErrorBoundary></StrictMode>);
