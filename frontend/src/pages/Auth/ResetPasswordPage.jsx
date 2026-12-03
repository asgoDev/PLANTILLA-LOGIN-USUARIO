import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import { useResetPassword } from '../../hooks/useAuthQueries';
import { resetPasswordSchema } from '../../validations/auth.js';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';

/**
 * `/restablecer` — definición de la nueva contraseña desde el enlace de un solo uso.
 *
 * Solo se renderiza cuando `capabilities.recoveryEnabled` es `true` (ver `App.jsx`).
 * El token viaja en la URL del enlace que envía el servidor; el formulario lo reenvía
 * en el cuerpo y no lo guarda en ningún sitio.
 */
export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const resetPasswordMutation = useResetPassword();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, newPassword: '', confirmPassword: '' },
  });

  const onSubmit = async (datos) => {
    try {
      await resetPasswordMutation.mutateAsync({
        token: datos.token,
        newPassword: datos.newPassword,
      });
      toast.success('Contraseña actualizada. Inicie sesión con su nueva contraseña.');
      navigate('/login', { replace: true });
    } catch (error) {
      const mensaje =
        error.response?.status === 429
          ? 'Demasiados intentos. Intente de nuevo en 15 minutos.'
          : 'El enlace no es válido o ya expiró. Solicite uno nuevo.';
      toast.error(mensaje);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-6 font-montserrat">
      <section className="w-full max-w-lg rounded-2xl bg-surface p-8 shadow-lg animate-fade-in-up">
        <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-xl bg-primary-container/20 text-primary">
          <Icon name="key" size="30px" />
        </div>
        <h1 className="mb-3 text-headline-lg font-headline-lg text-on-surface">
          Nueva contraseña
        </h1>
        <p className="mb-8 text-body-md text-on-surface-variant">
          Use al menos 8 caracteres, con mayúsculas, minúsculas y números.
        </p>

        {!token ? (
          <div className="space-y-6">
            <div className="rounded-xl border border-error-container/40 bg-error-container/20 p-md flex items-start gap-sm">
              <Icon name="link_off" size="20px" className="text-error mt-0.5 shrink-0" />
              <p className="text-body-sm text-on-surface">
                El enlace no contiene un token válido. Solicite uno nuevo desde la
                pantalla de recuperación.
              </p>
            </div>
            <Link to="/recuperar">
              <Button variant="primary" icon={<Icon name="mail" size="18px" />} className="w-full">
                Solicitar un enlace nuevo
              </Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <input type="hidden" {...register('token')} />
            <Input
              label="Nueva contraseña"
              icon="key"
              type="password"
              autoComplete="new-password"
              error={errors.newPassword?.message}
              {...register('newPassword')}
            />
            <Input
              label="Confirme la nueva contraseña"
              icon="key"
              type="password"
              autoComplete="new-password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
            <Button
              type="submit"
              loading={isSubmitting}
              className="w-full py-3.5"
              icon={<Icon name="check" size="20px" />}
            >
              Guardar contraseña
            </Button>
            <p className="text-center text-label-sm text-on-surface-variant">
              <Link to="/login" className="font-semibold text-primary hover:underline">
                Volver al inicio de sesión
              </Link>
            </p>
          </form>
        )}
      </section>
    </main>
  );
}
