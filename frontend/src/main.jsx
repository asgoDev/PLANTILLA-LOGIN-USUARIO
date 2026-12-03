import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { queryClient } from './lib/queryClient';
import { limpiarSesionLegada } from './stores/authStore';
import App from './App';
import './index.css';

// Migración T4: borra la clave legada que guardaba el token en `localStorage`
// antes de montar la app, para que ninguna sesión vieja sobreviva al despliegue.
limpiarSesionLegada();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            // Los colores salen de los tokens del tema activo (index.css), no de
            // hex fijos: así los toasts siguen al tema, incluidos los oscuros.
            style: {
              background: 'rgb(var(--color-surface-container))',
              color: 'rgb(var(--color-on-surface))',
              fontFamily: 'Montserrat, sans-serif',
              fontSize: '14px',
              fontWeight: '500',
              borderRadius: '12px',
              border: '1px solid rgb(var(--color-outline-variant) / 0.35)',
            },
            success: {
              iconTheme: {
                primary: 'rgb(var(--color-primary))',
                secondary: 'rgb(var(--color-on-primary))',
              },
            },
            error: {
              iconTheme: {
                primary: 'rgb(var(--color-error))',
                secondary: 'rgb(var(--color-on-error))',
              },
            },
          }}
        />
      </BrowserRouter>
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  </React.StrictMode>
);
