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
// Este script es temporal: en T1 su guardia se reemplaza por backend/tests/helpers/db.js.

import mongoose from 'mongoose';

const uriTest = process.env.MONGO_URI_TEST;
const uriReal = process.env.MONGO_URI;

const abortar = (motivo) => {
  console.error(`ABORTADO: ${motivo}`);
  process.exit(1);
};

if (!uriTest) abortar('MONGO_URI_TEST no está definida en el entorno.');
if (process.env.NODE_ENV === 'production') abortar('NODE_ENV=production: no se ejecuta contra la base real.');
if (uriReal && uriTest === uriReal) abortar('MONGO_URI_TEST es idéntica a MONGO_URI.');

let nombreBase;
try {
  nombreBase = new URL(uriTest).pathname.replace(/^\//, '');
} catch {
  abortar('MONGO_URI_TEST no es una URI válida.');
}
if (!nombreBase) abortar('MONGO_URI_TEST no incluye nombre de base de datos.');
if (!nombreBase.endsWith('_test')) abortar(`la base "${nombreBase}" no termina en _test.`);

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
  await mongoose.connect(uriTest, { serverSelectionTimeoutMS: 8000 });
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
