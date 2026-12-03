import { useAuthStore } from '../../stores/authStore';
import Icon from '../../components/ui/Icon';
import AdminDashboard from './admin/AdminDashboard';
import DashboardUnavailable from './shared/DashboardUnavailable';

const dashboardByRole = {
  admin: AdminDashboard,
  // Futuros roles:
  // barbero: BarberoDashboard,
};

/**
 * Sección Hero compartida entre todos los dashboards
 */
function HeroSection({ user }) {
  const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Buenos días';
    if (hour < 18) return 'Buenas tardes';
    return 'Buenas noches';
  };

  return (
    <div className="relative overflow-hidden rounded-xl bg-primary text-on-primary shadow-lg">
      {/*
        El degradado (primary → primary-container) va al 25 % de opacidad sobre el
        primario sólido. Motivo: en los temas oscuros el texto legible sobre `primary`
        es oscuro (`--color-on-primary`) y `primary-container` también lo es, así que un
        degradado a plena opacidad hunde el contraste del texto en algún punto del
        recorrido. Con la mezcla acotada al 25 % el texto mantiene el mínimo de 4,5:1
        en los temas verificados y se conserva la profundidad visual. El número no está
        fijado a ningún tema: si cambiás un token de la paleta, volvé a medir el
        contraste del texto sobre el gradiente.
      */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-primary via-primary-container to-primary opacity-25"
      />

      <div className="relative flex items-start justify-between p-8">
        <div>
          {/* Sin opacidad sobre el texto: con alfa bajo, `on-primary` no alcanza el
              mínimo de 4,5:1 en los temas de primario claro. La jerarquía la dan el
              tamaño y el peso tipográfico, no el alfa. */}
          <p className="text-body-md text-on-primary mb-1">{greeting()},</p>
          <h1 className="text-headline-lg font-headline-lg mb-2">
            {user?.nombre} {user?.apellido}
          </h1>
          <p className="text-body-md text-on-primary max-w-lg">
            Bienvenido a la plantilla full-stack con autenticación JWT, gestión de usuarios y
            auditoría de acciones.
          </p>
        </div>
        <div className="hidden md:flex items-center gap-2 bg-on-primary/10 px-4 py-2 rounded-lg backdrop-blur-sm">
          <Icon name="verified_user" size="20px" />
          <span className="text-label-lg font-bold uppercase">{user?.role}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * DashboardPage
 *
 * Enrutador de dashboard por rol. Selecciona y renderiza el componente adecuado
 * según el rol del usuario autenticado sin lógica condicional en la capa de vista.
 */
export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const RoleDashboard = dashboardByRole[role];

  return (
    <div className="space-y-lg animate-fade-in-up">
      <HeroSection user={user} />
      {RoleDashboard ? <RoleDashboard /> : <DashboardUnavailable role={role} />}
    </div>
  );
}
