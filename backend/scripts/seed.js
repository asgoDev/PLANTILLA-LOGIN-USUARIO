import 'dotenv/config';
import mongoose from 'mongoose';
import { userRepository } from '../src/container.js';
import { userPasswordSchema } from '../src/modules/users/user.validation.js';

const KNOWN_SEED_PASSWORDS = new Set([
    'admin123!',
    'contrasenasegura123!',
]);

const validateSeedPassword = (password) => {
    if (typeof password !== 'string' || !password.trim()) {
        throw new Error('SEED_PASSWORD es obligatoria.');
    }

    if (KNOWN_SEED_PASSWORDS.has(password.trim().toLowerCase())) {
        throw new Error('SEED_PASSWORD no puede usar una contraseña predeterminada conocida.');
    }

    if (!userPasswordSchema.safeParse(password).success) {
        throw new Error('SEED_PASSWORD no cumple la política de contraseñas.');
    }

    return password;
};

/**
 * Script para crear el primer usuario admin.
 * Ejecutar con: npm run seed
 */
const seed = async () => {
    try {
        const seedPassword = validateSeedPassword(process.env.SEED_PASSWORD);
        await mongoose.connect(process.env.MONGO_URI);
        console.log('✅ Conectado a MongoDB');

        const existingAdmin = await userRepository.findOne({ role: 'admin' });
        if (existingAdmin) {
            console.log('ℹ️  Ya existe un usuario admin:', existingAdmin.email);
            console.log('   No se creó un nuevo usuario.');
            process.exit(0);
        }

        const admin = await userRepository.create({
            nombre: process.env.SEED_NOMBRE || 'Admin',
            apellido: process.env.SEED_APELLIDO || 'Sistema',
            cedula: process.env.SEED_CEDULA || 'V-12345678',
            email: process.env.SEED_EMAIL || 'admin@plantilla.local',
            password: seedPassword,
            role: 'admin',
            cargo: 'Administrador',
            estado: 'activo',
            debeCambiarPassword: true,
            fechaNacimiento: '1990-01-01', // Se agrega para cumplir la restricción required en Mongoose
        });

        console.log('🎉 Usuario admin creado exitosamente:');
        console.log(`   Nombre:  ${admin.nombre} ${admin.apellido}`);
        console.log(`   Cédula:  ${admin.cedula}`);
        console.log(`   Email:   ${admin.email}`);
        console.log(`   Role:    ${admin.role}`);
        console.log('\nEl administrador deberá cambiar la contraseña en su primer inicio de sesión.');

        process.exit(0);
    } catch (error) {
        console.error('❌ Error en el seed:', error.message);
        process.exit(1);
    }
};

seed();
