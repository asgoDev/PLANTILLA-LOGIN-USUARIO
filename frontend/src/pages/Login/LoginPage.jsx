import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../stores/authStore';
import { useCapabilities } from '../../hooks/useAuthQueries';
import { loginSchema } from '../../validations/auth.js';
import { siteConfig } from '../../config/site.config';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';

/**
 * Mensajes del contrato (§3.1) → texto en español para el usuario.
 * Nunca se muestra el texto crudo del servidor ni las cadenas en inglés de la librería.
 */
const MENSAJES_POR_CODIGO = {
  INVALID_CREDENTIALS: 'Cédula/correo o contraseña incorrectos.',
  ACCOUNT_DISABLED: 'Su cuenta está desactivada. Contacte al administrador.',
  RATE_LIMITED: 'Demasiados intentos de inicio de sesión. Intente de nuevo en 15 minutos.',
  VALIDATION_ERROR: 'Revise los datos ingresados e intente de nuevo.',
  INVALID_ORIGIN: 'No se pudo validar el origen de la petición. Recargue la página e intente de nuevo.',
  AUTH_ERROR: 'No se pudo iniciar sesión. Intente de nuevo.',
  AUTH_INTERNAL_ERROR: 'Error del servidor. Intente de nuevo más tarde.',
};

const MENSAJE_GENERICO = 'No se pudo iniciar sesión. Intente de nuevo.';
const MENSAJE_SIN_CONEXION = 'No se pudo conectar con el servidor. Verifique su conexión.';

/** Traduce el error de la petición a un mensaje propio a partir del código del contrato. */
const mensajeDeError = (error) => {
  if (!error?.response) return MENSAJE_SIN_CONEXION;
  return MENSAJES_POR_CODIGO[error.response.data?.code] ?? MENSAJE_GENERICO;
};

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, isLoading } = useAuthStore();
  // La recuperación autoservicio solo se ofrece si el servidor la tiene montada
  // (`recoveryEnabled`, derivado del flag). Apagada, el enlace ni siquiera existe.
  const { capabilities } = useCapabilities();
  const recuperacionDisponible = capabilities.recoveryEnabled === true;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
  });

  const onSubmit = async (data) => {
    try {
      // Si es solo números, anteponer "V-" (personal venezolano)
      let identifier = data.identifier.trim();
      if (/^\d+$/.test(identifier)) {
        identifier = `V-${identifier}`;
      }

      const session = await login(identifier, data.password);
      toast.success('¡Bienvenido al sistema!');
      navigate(session.user.debeCambiarPassword ? '/cambiar-password' : '/', { replace: true });
    } catch (error) {
      toast.error(mensajeDeError(error));
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* ── Panel Izquierdo: Branding ── */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden">
        {/*
          Fondo tematizado: primario sólido + el degradado original al 25 % de
          opacidad. Sin ese límite, el texto sobre `primary-container` (que es
          oscuro en dark/midnight/matrix) queda ilegible, porque en esos temas
          `--color-on-primary` es oscuro. Todos los blancos fijos pasan a
          `on-primary`, que es el token con el que cada tema empareja `primary`.
        */}
        <div className="absolute inset-0 bg-primary" />
        <div className="absolute inset-0 bg-gradient-to-br from-primary via-primary-container to-primary opacity-25 animate-gradient" />
        {/* <div className="absolute inset-0 bg-[#006a3bff] bg-cover bg-[position:25%_center] bg-no-repeat blur-[1px]" /> */}

        {/* Pattern Overlay */}
        <div className="absolute inset-0 opacity-15">
          <div className="absolute top-20 left-20 w-64 h-64 border-2 border-on-primary/35 rounded-full" />
          <div className="absolute bottom-32 right-16 w-48 h-48 border-2 border-on-primary/25 rounded-full" />
          <div className="absolute bottom-1/3 left-1/4 w-32 h-32 border-2 border-on-primary/40 rounded-full animate-pulse-ring" />
        </div>

        {/* Content */}
        <div className="relative z-10 flex flex-col justify-center items-center w-full p-12 text-on-primary">
          {/* Logo */}
          <div className="w-36 h-36 rounded-2xl bg-on-primary/15 backdrop-blur-sm flex items-center justify-center mb-8 shadow-2xl border border-on-primary/20">
            <Icon name="shield" className="text-6xl text-on-primary" />
          </div>

          <h1 className="text-display-lg font-display-lg text-center mb-4">
            {siteConfig.siteName}
          </h1>
          <p className="text-body-lg text-center text-on-primary max-w-md leading-relaxed">
            Sesión por cookie, usuarios y auditoría
          </p>

          {/* Tarjetas decorativas: fondo `on-primary/10` y texto a plena
              opacidad. Con /60 el texto de 12 px bajaba de 3:1 en los temas de
              primario claro, así que la jerarquía queda en tamaño y peso. */}
          <div className="mt-12 grid grid-cols-2 gap-4 max-w-sm w-full">
            <div className="bg-on-primary/10 backdrop-blur-sm rounded-xl p-4 border border-on-primary/10">
              <Icon name="shield" className="text-secondary-container mb-2" />
              <p className="text-sm font-semibold">Seguro</p>
              <p className="text-xs text-on-primary">Sesión por cookie</p>
            </div>
            <div className="bg-on-primary/10 backdrop-blur-sm rounded-xl p-4 border border-on-primary/10">
              <Icon name="speed" className="text-secondary-container mb-2" />
              <p className="text-sm font-semibold">Eficiente</p>
              <p className="text-xs text-on-primary">Gestión en tiempo real</p>
            </div>
            <div className="bg-on-primary/10 backdrop-blur-sm rounded-xl p-4 border border-on-primary/10">
              <Icon name="group" className="text-secondary-container mb-2" />
              <p className="text-sm font-semibold">Usuarios</p>
              <p className="text-xs text-on-primary">CRUD con roles</p>
            </div>
            <div className="bg-on-primary/10 backdrop-blur-sm rounded-xl p-4 border border-on-primary/10">
              <Icon name="monitoring" className="text-secondary-container mb-2" />
              <p className="text-sm font-semibold">Auditoría</p>
              <p className="text-xs text-on-primary">Trazabilidad total</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Panel Derecho: Formulario ── */}
      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="w-full max-w-md animate-fade-in-up">
          {/* Mobile logo */}
          <div className="lg:hidden flex flex-col items-center mb-8 gap-2">
            <div className="w-20 h-20 rounded-xl flex items-center justify-center bg-primary-container/20 text-primary">
              <Icon name="shield" className="text-4xl" />
            </div>
            <h1 className="text-headline-md font-headline-md text-primary">{siteConfig.siteName}</h1>
          </div>

          {/* Header */}
          <div className="mb-8">
            <h2 className="text-headline-lg font-headline-lg text-on-surface mb-2">
              Iniciar Sesión
            </h2>
            <p className="text-body-md text-on-surface-variant">
              Ingrese sus credenciales para acceder al sistema
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <Input
              label="Cédula o Correo Electrónico"
              icon="badge"
              type="text"
              placeholder="12345678 ó usuario@correo.com"
              error={errors.identifier?.message}
              autoComplete="username"
              {...register('identifier')}
            />

            <Input
              label="Contraseña"
              icon="lock"
              type="password"
              placeholder="••••••••"
              error={errors.password?.message}
              autoComplete="current-password"
              {...register('password')}
            />

            <Button
              type="submit"
              loading={isLoading}
              className="w-full py-3.5 text-body-md mt-2"
              icon={<Icon name="login" size="20px" />}
            >
              Ingresar
            </Button>

            {recuperacionDisponible && (
              <div className="text-center">
                <Link
                  to="/recuperar"
                  className="text-label-sm font-semibold text-primary hover:underline"
                >
                  ¿Olvidó su contraseña?
                </Link>
              </div>
            )}
          </form>

          {/* Footer */}
          <div className="mt-8 text-center">
            <p className="text-label-sm text-on-surface-variant">
              Sistema protegido. Solo personal autorizado.
            </p>
            <div className="flex items-center justify-center gap-2 mt-3 text-outline">
              <Icon name="lock" size="14px" />
              <span className="text-[11px]">Conexión segura • TLS 1.3</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
