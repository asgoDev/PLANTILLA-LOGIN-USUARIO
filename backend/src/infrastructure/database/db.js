import mongoose from 'mongoose';

import { PROPOSITOS, resolverDestino, verificarConexion } from './destino-bd.js';

/** Espera entre reintentos de conexión. */
const ESPERA_REINTENTO_MS = 5000;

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
      console.error(`❌ Error de conexión a MongoDB: ${error.error || error.message}`);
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
