import { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './stores/authStore';
import { useUiStore } from './stores/uiStore';
import { useCapabilities } from './hooks/useAuthQueries';
import ProtectedRoute from './components/layout/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';
import RequireRole, { ROLES_ADMIN } from './components/layout/RequireRole';
import LoginPage from './pages/Login/LoginPage';
import ForgotPasswordPage from './pages/Auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/Auth/ResetPasswordPage';
import DashboardPage from './pages/Dashboard/DashboardPage';
import NotFoundPage from './pages/NotFoundPage';
import UsersPage from './pages/Users/UsersPage';
import UserFormPage from './pages/Users/UserFormPage';
import AuditoriaPage from './pages/Auditoria/AuditoriaPage';
import ProfilePage from './pages/Profile/ProfilePage';
import ChangePasswordPage from './pages/Profile/ChangePasswordPage';

function App() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const inicializando = useAuthStore((s) => s.inicializando);
  const checkAuth = useAuthStore((s) => s.checkAuth);
  const theme = useUiStore((s) => s.theme);

  // Rutas de recuperación condicionadas (§S5, S7): con el flag apagado el servidor no
  // monta `forgot-password`/`reset-password`, así que `/recuperar` y `/restablecer`
  // renderizan el mismo `NotFound` que cualquier ruta inexistente.
  const { capabilities } = useCapabilities();
  const recuperacionDisponible = capabilities.recoveryEnabled === true;

  // ── Verificación de sesión al montar ────────────────────────────
  // La sesión vive en una cookie HttpOnly: se pregunta al servidor siempre, sin
  // depender de ningún indicador persistido. Un 401 deja el estado limpio y la
  // navegación cae en /login; no hay countdown local ni expiración que calcular.
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Revalidar al volver a la pestaña: si la sesión fue revocada en otro sitio,
  // el 401 se detecta al instante y no al vencer un temporizador del cliente.
  useEffect(() => {
    const alVolverAlFoco = () => {
      checkAuth();
    };

    window.addEventListener('focus', alVolverAlFoco);
    return () => window.removeEventListener('focus', alVolverAlFoco);
  }, [checkAuth]);

  // ── Tema ────────────────────────────────────────────────────────
  // El tema inicial ya fue aplicado por el script bloqueante en index.html
  // (sin flash). Este efecto solo sincroniza cuando el usuario lo cambia
  // en runtime desde el selector de tema.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Estado de arranque: mientras se verifica la cookie no se navega a ninguna ruta,
  // así una recarga con sesión válida no pasa por /login.
  if (inicializando) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background font-montserrat">
        <div className="relative flex items-center justify-center mb-6">
          <div className="absolute w-16 h-16 rounded-full border-4 border-primary/30 animate-ping"></div>
          <div className="w-16 h-16 rounded-full border-4 border-t-primary border-r-transparent border-b-transparent border-l-transparent animate-spin"></div>
          <div className="absolute text-primary">
            <span className="material-symbols-outlined text-3xl font-bold fill-icon">shield_lock</span>
          </div>
        </div>
        <h2 className="text-headline-sm text-on-surface mb-2 animate-pulse">Verificando sesión</h2>
        <p className="text-body-sm text-on-surface-variant max-w-xs text-center">
          Por favor espere un momento mientras validamos sus credenciales de seguridad...
        </p>
      </div>
    );
  }


  return (
    <Routes>
      <Route
        path="/login"
        element={isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />}
      />

      <Route
        path="/recuperar"
        element={recuperacionDisponible ? <ForgotPasswordPage /> : <NotFoundPage />}
      />

      <Route
        path="/restablecer"
        element={recuperacionDisponible ? <ResetPasswordPage /> : <NotFoundPage />}
      />

      <Route element={<ProtectedRoute />}>
        <Route path="cambiar-password" element={<ChangePasswordPage />} />
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route element={<RequireRole roles={ROLES_ADMIN} />}>
            <Route path="usuarios" element={<UsersPage />} />
            <Route path="usuarios/nuevo" element={<UserFormPage />} />
            <Route path="usuarios/:id" element={<UserFormPage />} />
            <Route path="auditoria" element={<AuditoriaPage />} />
          </Route>
          <Route path="perfil" element={<ProfilePage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default App;
