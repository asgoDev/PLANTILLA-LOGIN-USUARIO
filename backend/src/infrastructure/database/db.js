import mongoose from 'mongoose';

import { PROPOSITOS, resolverDestino, verificarConexion } from './destino-bd.js';

/** Espera entre reintentos de conexión. */
const ESPERA_REINTENTO_MS = 5000;

/**
 * Identificador técnico admitido en el log (nombre o código de error). Solo letras,
 * dígitos, `_`, `.` y `-`: no admite espacios, `:`, `/` ni `@`, así que no puede
 * arrastrar una URI, un host, un puerto ni credenciales.
 */
const IDENTIFICADOR_SEGURO = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/** Devuelve el valor si es un identificador técnico seguro; en cualquier otro caso `null`. */
const identificadorSeguro = (valor) => {
  if (typeof valor === 'number' && Number.isFinite(valor)) valor = String(valor);
  return typeof valor === 'string' && IDENTIFICADOR_SEGURO.test(valor) ? valor : null;
};

/**
 * Redacta un error de conexión para registrarlo sin filtrar datos de conexión.
 *
 * El driver incluye el host y el puerto en `message` y `stack`, y las credenciales en
 * la URI: nada de eso se imprime. Se conserva la señal de diagnóstico (`name` y `code`,
 * con el `code` del `reason` del driver como respaldo) y se devuelve una sola línea.
 *
 * @param {unknown} error error de `mongoose.connect` o de cualquier capa del driver
 * @returns {string} descripción redactada, sin URI, host, puerto ni credenciales
 */
export const redactarErrorDeConexion = (error) => {
  const nombre =
    identificadorSeguro(error?.name) ?? identificadorSeguro(error?.constructor?.name) ?? 'Error desconocido';

  const codigo =
    identificadorSeguro(error?.code) ??
    identificadorSeguro(error?.reason?.code) ??
    identificadorSeguro(error?.cause?.code);

  return codigo ? `${nombre} (código: ${codigo})` : nombre;
};

/**
 * Conecta reintentando mientras la base no esté disponible (arranque en frío). El
 * destino se resuelve una sola vez en `connectDB`.
 *
 * @param {string} uri cadena de conexión ya validada por `resolverDestino`
 * @returns {Promise<import('mongoose').Mongoose>}
 */
const conectarConReintentos = async (uri) => {
  for (;;) {
    try {
      return await mongoose.connect(uri);
    } catch (error) {
      // Nunca el error crudo: el driver incluye host, puerto y URI en el mensaje.
      console.error(`❌ Error de conexión a MongoDB: ${redactarErrorDeConexion(error)}`);
      console.log('🔄 Reintentando conectar en 5 segundos...');
      await new Promise((resolve) => setTimeout(resolve, ESPERA_REINTENTO_MS));
    }
  }
};

const connectDB = async () => {
  // Ruteo único (S8): la app usa MONGO_URI y se niega a arrancar con NODE_ENV=test.
  const destino = resolverDestino({ proposito: PROPOSITOS.APP });

  const conn = await conectarConReintentos(destino.uri);

  // Solo el nombre de la base, nunca la URI ni el host.
  verificarConexion(conn.connection, destino.nombreBase);
  console.log(`✅ MongoDB conectado — base de datos: "${conn.connection.name}"`);

  // ── Limpiar índices huérfanos de schemas anteriores ──
  await cleanStaleIndexes(conn);
};

/**
 * Elimina índices que ya no corresponden al schema actual.
 * Resuelve errores como: E11000 duplicate key ... index: username_1
 */
const cleanStaleIndexes = async (conn) => {
  try {
    const db = conn.connection.db;
    const collections = await db.listCollections().toArray();

    for (const col of collections) {
      const collection = db.collection(col.name);
      const indexes = await collection.indexes();

      for (const index of indexes) {
        // Ignorar el índice _id por defecto
        if (index.name === '_id_') continue;

        const fields = Object.keys(index.key);
        // Detectar índices de campos que probablemente no existen
        const staleFields = ['username', 'userName'];
        const isStale = fields.some((f) => staleFields.includes(f));

        if (isStale) {
          await collection.dropIndex(index.name);
          console.log(`🧹 Índice huérfano eliminado: ${col.name}.${index.name}`);
        }
      }
    }
  } catch (error) {
    // No es crítico, solo informar
    console.warn('⚠️ No se pudieron limpiar índices:', error.message);
  }
};

export default connectDB;
