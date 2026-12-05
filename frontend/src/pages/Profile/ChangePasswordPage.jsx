import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import { useChangePassword } from '../../hooks/useProfileQueries';
import { changePasswordSchema } from '../../validations/profile';
import { useAuthStore } from '../../stores/authStore';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { extraerMensajeDeError } from '../../utils/errores';

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const logout = useAuthStore((state) => state.logout);
  const changePasswordMutation = useChangePassword();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const onSubmit = async (data) => {
    try {
      await changePasswordMutation.mutateAsync(data);
      toast.success('Contraseña actualizada. Inicie sesión con su nueva contraseña.');
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      toast.error(extraerMensajeDeError(error, 'Error al cambiar la contraseña.'));
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-6 font-montserrat">
      <section className="w-full max-w-lg rounded-2xl bg-surface p-8 shadow-lg animate-fade-in-up">
        <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-xl bg-primary-container/20 text-primary">
          <Icon name="lock_reset" size="30px" />
        </div>
        <h1 className="mb-3 text-headline-lg font-headline-lg text-on-surface">
          Actualice su contraseña
        </h1>
        <p className="mb-8 text-body-md text-on-surface-variant">
          Por seguridad, debe crear una contraseña personal antes de continuar.
          Use al menos 8 caracteres, con mayúsculas, minúsculas y números.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <Input
            label="Contraseña actual"
            icon="lock"
            type="password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            {...register('currentPassword')}
          />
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
            loading={isSubmitting || changePasswordMutation.isPending}
            className="w-full py-3.5"
            icon={<Icon name="check" size="20px" />}
          >
            Guardar contraseña
          </Button>
        </form>
      </section>
    </main>
  );
}
