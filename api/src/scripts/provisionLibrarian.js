const bcrypt = require('bcryptjs');
const connectDB = require('../config/database.js');
const { UserModel } = require('../models/user.model.js');
const EMAIL = 'slincon.nyaosi@barongo.demo';

async function run() {
    try {
        await connectDB();
        const existing = await UserModel.findOne({ email: EMAIL }).select('role isDeleted').lean();
        if (existing) {
            console.error(`Account ${EMAIL} already exists (role: ${existing.role}, deleted: ${Boolean(existing.isDeleted)}). No changes were made.`);
            process.exitCode = 2;
            return;
        }
        const password = process.env.LIBRARIAN_INITIAL_PASSWORD;
        if (!password || password.length < 8) {
            console.error('Set LIBRARIAN_INITIAL_PASSWORD in the environment before provisioning. No account was created.');
            process.exitCode = 2;
            return;
        }
        const firstName = process.env.LIBRARIAN_FIRST_NAME || 'Slincon';
        const lastName = process.env.LIBRARIAN_LAST_NAME || 'Nyaosi';
        await UserModel.create({ firstName, lastName, email: EMAIL, password: await bcrypt.hash(password, 10), role: 'librarian', isActive: true });
        console.log(`Librarian account created for ${EMAIL}. Password was not printed.`);
    } catch (error) {
        console.error(`Librarian provisioning failed (${error.code || error.name}).`);
        process.exitCode = 1;
    } finally {
        const mongoose = require('mongoose');
        await mongoose.disconnect().catch(() => {});
    }
}
run();
