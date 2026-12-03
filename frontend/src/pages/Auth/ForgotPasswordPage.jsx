import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import { useForgotPassword } from '../../hooks/useAuthQueries';
import { forgotPasswordSchema } from '../../validations/auth.js';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';

/**
 * `/recuperar` — solicitud de enlace de recuperación.
 *
 * Solo se renderiza cuando `capabilities.recoveryEnabled` es `true` (ver `App.jsx`):
 * con el flag apagado el servidor no monta `POST /auth/forgot-password` y la ruta cae
 * en `NotFoundPage`, así que la UI nunca provoca un 404 evitable.
 *
 * La respuesta es siempre la misma para no revelar si el correo pertenece a una cuenta.
 */
const MENSAJE_ENVIADO =
  'Si el correo corresponde a una cuenta, recibirá un enlace para restablecer la contraseña. Revise también la carpeta de correo no deseado.';

export default function ForgotPasswordPage() {
  const [enviado, setEnviado] = useState(false);
  const forgotPasswordMutation = useForgotPassword();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (datos) => {
    try {
      await forgotPasswordMutation.mutateAsync(datos);
      setEnviado(true);
      toast.success('Solicitud enviada.');
    } catch (error) {
      if (error.response?.status === 429) {
        toast.error('Demasiadas solicitudes. Intente de nuevo en 15 minutos.');
        return;
      }
      // Cualquier otro fallo conserva la respuesta genérica: no se enumera.
      setEnviado(true);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-6 font-montserrat">
      <section className="w-full max-w-lg rounded-2xl bg-surface p-8 shadow-lg animate-fade-in-up">
        <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-xl bg-primary-container/20 text-primary">
          <Icon name="lock_reset" size="30px" />
        </div>
        <h1 className="mb-3 text-headline-lg font-headline-lg text-on-surface">
          Recuperar acceso
        </h1>
        <p className="mb-8 text-body-md text-on-surface-variant">
          Indique el correo de su cuenta y le enviaremos un enlace de un solo uso para
          crear una nueva contraseña.
        </p>

        {enviado ? (
          <div className="space-y-6">
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-md flex items-start gap-sm">
              <Icon name="mark_email_read" size="20px" className="text-primary mt-0.5 shrink-0" />
              <p className="text-body-sm text-on-surface">{MENSAJE_ENVIADO}</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link to="/login">
                <Button variant="primary" icon={<Icon name="login" size="18px" />} className="w-full sm:w-auto">
                  Volver al inicio de sesión
                </Button>
              </Link>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEnviado(false)}
                className="w-full sm:w-auto"
              >
                Usar otro correo
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <Input
              label="Correo electrónico"
              icon="mail"
              type="email"
              autoComplete="email"
              placeholder="ejemplo@correo.com"
              error={errors.email?.message}
              {...register('email')}
            />
            <Button
              type="submit"
              loading={isSubmitting}
              className="w-full py-3.5"
              icon={<Icon name="send" size="20px" />}
            >
              Enviar enlace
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
