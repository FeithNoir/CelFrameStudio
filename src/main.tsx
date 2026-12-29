import {createRoot} from 'react-dom/client';
import StudioPage from './pages/studio/studio.page';
import {NotFoundPage} from './shared/NotFoundPage';
import './index.css';

function isStudioPath(pathname: string): boolean {
  return pathname === '/' || pathname === '/index.html';
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('CelFrame Studio could not find the root element.');
}

createRoot(root).render(isStudioPath(window.location.pathname) ? <StudioPage /> : <NotFoundPage />);
