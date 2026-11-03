const jwt = require('jsonwebtoken');

const { UserModel } = require('../models/user.model.js');
const TeacherModel = require('../models/teacher.model.js');
const ENV = require('../config/env.js');

const protectTeacher = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ message: 'Not authorized. No token provided.' });
        }

        const token = authHeader.split(' ')[1];
        if (!token) {
            return res.status(401).json({ message: 'Not authorized. No token provided.' });
        }

        let decoded;
        try {
            decoded = jwt.verify(token, ENV.JWT_SECRET);
        } catch {
            return res.status(401).json({ message: 'Not authorized. Invalid or expired token.' });
        }

        const user = await UserModel.findById(decoded.id);
        if (!user || user.isDeleted) {
            return res.status(401).json({ message: 'Not authorized. User not found.' });
        }

        if (!user.isActive) {
            return res.status(403).json({
                message: 'Account is banned. Contact the school administration.',
            });
        }

        const teacher = await TeacherModel.findOne({ user: user._id });
        if (!teacher) {
            return res.status(403).json({ message: 'Access denied. This account has no teacher profile.' });
        }

        // A Teacher profile is the authoritative link for teacher-only APIs.
        // Some migrated/demo accounts have a stale User.role value; the profile
        // association lets legitimate teachers continue while still denying
        // every account without a Teacher record.
        if (user.role !== 'teacher') {
            user.role = 'teacher';
            await user.save();
        }

        req.user = user;
        req.teacher = teacher;
        next();
    } catch (error) {
        next(error);
    }
};

module.exports = { protectTeacher };
