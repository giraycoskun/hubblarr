import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { ApiError } from './api';
import { ToastProvider } from './components/Toast';
import './styles.css';

// The Amp portal signs in through a helper path; keep the SPA on its normal route.
if (window.location.pathname.startsWith('/__amp_auth/')) {
  window.history.replaceState(null, '', '/');
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: (attempt, error) => {
        if (error instanceof ApiError && error.status > 0 && error.status < 500) return false;
        return attempt < 2;
      }
    },
    mutations: {
      retry: false
    }
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <App />
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);
