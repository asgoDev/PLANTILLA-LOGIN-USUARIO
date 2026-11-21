// Verificación de conexión a la base de datos de tests.
//
// Uso (desde backend/, con Node >= 20.6):
//   node --env-file=.env scripts/verificar-mongo-test.mjs
//
// Reglas de seguridad:
// - Nunca imprime la URI, el usuario, la contraseña ni el host.
// - Solo informa el nombre de la base, el resultado del ping y las colecciones.
// - Aborta si falta la variable, si apunta a la base real o si el nombre no termina en _test.
//
// Este script es una utilidad de diagnóstico: el ruteo lo resuelve destino-bd.js
// (propósito `tests`), igual que la suite.

import mongoose from 'mongoose';

import { PROPOSITOS, resolverDestino, verificarConexion } from '../src/infrastructure/database/destino-bd.js';

const uriTest = process.env.MONGO_URI_TEST;
const uriReal = process.env.MONGO_URI;

const abortar = (motivo) => {
  console.error(`ABORTADO: ${motivo}`);
  process.exit(1);
};

let destino;
try {
  destino = resolverDestino({ proposito: PROPOSITOS.TESTS });
} catch (error) {
  abortar(error.message);
}

const redactar = (texto) => {
  let salida = String(texto);
  for (const secreta of [uriTest, uriReal]) {
    if (!secreta) continue;
    salida = salida.split(secreta).join('<uri-oculta>');
    try {
      const partes = new URL(secreta);
      if (partes.password) salida = salida.split(partes.password).join('<password-oculto>');
      if (partes.username) salida = salida.split(partes.username).join('<usuario-oculto>');
      if (partes.hostname) salida = salida.split(partes.hostname).join('<host-oculto>');
    } catch {
      // Si no se puede descomponer, queda solo el reemplazo de la URI completa.
    }
  }
  return salida;
};

try {
  await mongoose.connect(destino.uri, { serverSelectionTimeoutMS: 8000 });
  verificarConexion(mongoose.connection, destino.nombreBase);
  const ping = await mongoose.connection.db.admin().ping();
  const base = mongoose.connection.name;
  const colecciones = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name);

  console.log(`OK: conexión establecida con "${base}"`);
  console.log(`ping: ${JSON.stringify(ping)}`);
  console.log(`colecciones existentes: ${colecciones.length === 0 ? '(ninguna, la base se crea al primer insert)' : colecciones.join(', ')}`);
} catch (error) {
  console.error(`FALLO: ${error.name}: ${redactar(error.message).slice(0, 300)}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
