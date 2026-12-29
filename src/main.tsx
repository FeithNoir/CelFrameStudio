import {lazy, Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {NotFoundPage} from './shared/NotFoundPage';
import './index.css';

const StudioPage = lazy(() => import('./pages/studio/studio.page'));

function isStudioPath(pathname: string): boolean {
  return pathname === '/' || pathname === '/index.html';
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('CelFrame Studio could not find the root element.');
}

createRoot(root).render(
  isStudioPath(window.location.pathname) ? (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: '100dvh',
            background: '#141619',
          }}
        />
      }
    >
      <StudioPage />
    </Suspense>
  ) : (
    <NotFoundPage />
  )
);
