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
        El degradado original (primary → primary-container) se mantiene, pero al
        25 % de opacidad sobre el primario sólido. Motivo: en `dark`, `midnight` y
        `matrix` el texto legible sobre `primary` es oscuro (`--color-on-primary`)
        y `primary-container` también es oscuro, así que un degradado a plena
        opacidad deja el texto por debajo de 3:1 en algún punto del recorrido.
        Acotada la mezcla al 25 %, `--color-on-primary` conserva ≥4,5:1 en los 8
        temas (peor caso: midnight ≈5,6:1) y se conserva la profundidad visual.
      */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-primary via-primary-container to-primary opacity-25"
      />

      <div className="relative flex items-start justify-between p-8">
        <div>
          {/* Sin opacidad sobre el texto: `on-primary/70` y `/80` caían a 3,3:1
              en los temas con primario claro (ocean). La jerarquía la dan el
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
