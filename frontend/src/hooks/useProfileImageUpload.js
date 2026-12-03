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
 * dura el servicio. `subirImagen` no silencia el error —lo relanza— para que quien
 * llama decida qué mostrar; `ProfilePage` mantiene su `try/catch` porque muestra su
 * propio toast y limpia el `input` en el `finally`. El hook devuelve la acción y el
 * estado de subida, no el último fallo.
 *
 * @returns {{
 *   subirImagen: (archivo: File) => Promise<{ url: string, isMock: boolean }>,
 *   subiendo: boolean,
 * }}
 */
export function useProfileImageUpload() {
  const [subiendo, setSubiendo] = useState(false);

  const subirImagen = useCallback(async (archivo) => {
    setSubiendo(true);
    try {
      return await uploadImageToCloudinary(archivo);
    } finally {
      setSubiendo(false);
    }
  }, []);

  return { subirImagen, subiendo };
}
