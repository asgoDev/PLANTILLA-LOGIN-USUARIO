import { useCallback, useState } from 'react';
import { uploadImageToCloudinary } from '../services/cloudinaryService';

/**
 * Subida de la imagen de perfil a Cloudinary (o maqueta local).
 *
 * No es una mutación de TanStack porque no toca el backend de la aplicación: el
 * archivo va a Cloudinary —o se convierte en Data URL en modo maqueta— y la URL
 * resultante se persiste después con `useUpdateProfilePhoto`. El hook existe para que
 * la página no importe `services/` y el flujo quede página → hook → servicio.
 *
 * El estado de la subida vive aquí, no en la página: `subiendo` cubre el tramo que
 * dura el servicio y `error` conserva el último fallo. `subirImagen` no lo silencia
 * —relanza el error— para que quien llama decida qué mostrar; `ProfilePage` mantiene
 * su `try/catch` porque muestra su propio toast y limpia el `input` en el `finally`.
 *
 * @returns {{
 *   subirImagen: (archivo: File) => Promise<{ url: string, isMock: boolean }>,
 *   subiendo: boolean,
 *   error: unknown,
 * }}
 */
export function useProfileImageUpload() {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState(null);

  const subirImagen = useCallback(async (archivo) => {
    setSubiendo(true);
    setError(null);
    try {
      return await uploadImageToCloudinary(archivo);
    } catch (err) {
      setError(err);
      throw err;
    } finally {
      setSubiendo(false);
    }
  }, []);

  return { subirImagen, subiendo, error };
}
