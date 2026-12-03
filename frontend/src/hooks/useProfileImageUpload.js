import { useCallback } from 'react';
import { uploadImageToCloudinary } from '../services/cloudinaryService';

/**
 * Subida de la imagen de perfil a Cloudinary (o maqueta local).
 *
 * No es una mutación de TanStack porque no toca el backend de la aplicación: el
 * archivo va a Cloudinary —o se convierte en Data URL en modo maqueta— y la URL
 * resultante se persiste después con `useUpdateProfilePhoto`. El hook existe para que
 * la página no importe `services/` y el flujo quede página → hook → servicio.
 *
 * @returns {(archivo: File) => Promise<{ url: string, isMock: boolean }>}
 */
export function useProfileImageUpload() {
  return useCallback((archivo) => uploadImageToCloudinary(archivo), []);
}
