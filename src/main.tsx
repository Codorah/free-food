import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import 'leaflet/dist/leaflet.css';
import App from './App.tsx';
import { MapsProvider } from './components/AppMap.tsx';
import { AuthProvider } from './lib/auth.tsx';
import { LocationProvider } from './lib/location.tsx';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});

// The admin dashboard is a separate page, loaded only when /admin is opened.
const AdminApp = lazy(() => import('./admin/AdminApp.tsx'));
const isAdmin = window.location.pathname.replace(/\/+$/, '') === '/admin';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {isAdmin ? (
        <Suspense fallback={null}>
          <AdminApp />
        </Suspense>
      ) : (
      <AuthProvider>
        <LocationProvider>
          <MapsProvider>
            <App />
          </MapsProvider>
        </LocationProvider>
      </AuthProvider>
      )}
    </QueryClientProvider>
  </StrictMode>,
);
