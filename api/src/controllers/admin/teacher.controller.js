const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

const TeacherModel = require('../../models/teacher.model.js');
const ClassModel = require('../../models/class.model.js');
const CourseModel = require('../../models/course.model.js');
const { UserModel } = require('../../models/user.model.js');
const ENV = require('../../config/env.js');
const { uploadFiles, deleteFromCloudinaryMany } = require('../../middleware/multer.middleware.js');
const generatePassword = require('../../utils/generatePassword.js');
const mailer = require('../../utils/Mailer.js');
const { teacherCredentialsEmail } = require('../../utils/emailTemplates.js');
const {
    parseJson,
    isTrue,
    normalizeAddress,
    normalizeContactInfo,
    normalizeSocialMedia,
    normalizeGender,
    emailTaken,
    findUserIds,
    populateUser,
} = require('../../utils/userHelpers.js');
const {
    ID_TYPES,
    isValidIdType,
    needsIdBack,
    normalizeIdType,
} = require('../../utils/idTypes.js');

const isValidEmail = (value) => /^\S+@\S+\.\S+$/.test(String(value).trim());

const teacherPopulate = [
    populateUser,
    {
        path: 'classes',
        select: 'className classCode grade academicYear isActive',
    },
];

const parseObjectIds = (value) => {
    if (!value) return [];

    let items = value;
    if (typeof value === 'string') {
        try {
            items = JSON.parse(value);
        } catch {
            items = value.split(',').map((item) => item.trim()).filter(Boolean);
        }
    }

    if (!Array.isArray(items)) return [];

    return [
        ...new Set(
            items
                .map((item) => {
                    if (item && typeof item === 'object') {
                        return String(item._id || item.id || '').trim();
                    }
                    return String(item).trim();
                })
                .filter((id) => mongoose.Types.ObjectId.isValid(id))
        ),
    ];
};

const resolveClassIds = async (classes) => {
    const classIds = parseObjectIds(classes);

    if (!classIds.length) {
        const error = new Error('At least one class is required');
        error.statusCode = 400;
        throw error;
    }

    const foundClasses = await ClassModel.find({ _id: { $in: classIds } }).select('_id');

    if (foundClasses.length !== classIds.length) {
        const error = new Error('One or more selected classes were not found');
        error.statusCode = 404;
        throw error;
    }

    return classIds;
};

const syncTeacherClasses = async (teacherId, previousClassIds = [], nextClassIds = []) => {
    const previousIds = previousClassIds.map((id) => id.toString());
    const nextIds = nextClassIds.map((id) => id.toString());
    const previousSet = new Set(previousIds);
    const nextSet = new Set(nextIds);

    const removedIds = previousIds.filter((id) => !nextSet.has(id));
    const addedIds = nextIds.filter((id) => !previousSet.has(id));

    const updates = [];

    if (removedIds.length) {
        updates.push(
            ClassModel.updateMany(
                { _id: { $in: removedIds } },
                { $pull: { teachers: teacherId } }
            )
        );
    }

    if (addedIds.length) {
        updates.push(
            ClassModel.updateMany(
                { _id: { $in: addedIds } },
                { $addToSet: { teachers: teacherId } }
            )
        );
    }

    if (updates.length) {
        await Promise.all(updates);
    }
};

const addTeacher = async (req, res, next) => {
    let createdUserId = null;
    let createdTeacherId = null;
    const uploadedUrls = [];

    try {
        const { firstName, lastName, email, isActive, identificationType, gender, dateOfBirth } =
            req.body;
        const demoEnrollment = isTrue(req.body.demoEnrollment);

        if (demoEnrollment && !isTrue(ENV.DEMO_ACCOUNT_CREATION_ENABLED)) {
            return res.status(403).json({ message: 'Demo account creation is disabled on this server' });
        }
        if (demoEnrollment && !ENV.DEMO_DEFAULT_PASSWORD) {
            return res.status(503).json({ message: 'DEMO_DEFAULT_PASSWORD is not configured on the API' });
        }

        const contactInfo = normalizeContactInfo(parseJson(req.body.contactInfo, {}));
        const address = normalizeAddress(parseJson(req.body.address, {}));
        const socialMedia = normalizeSocialMedia(parseJson(req.body.socialMedia, {}));
        const qualificationTitles = parseJson(req.body.qualificationTitles, []);

        if (!firstName?.trim() || !lastName?.trim() || !email?.trim()) {
            return res.status(400).json({
                message: 'First name, last name, and email are required',
            });
        }

        if (!isValidEmail(email)) {
            return res.status(400).json({
                message: 'Please provide a valid teacher email address',
            });
        }

        let classIds;
        try {
            classIds = await resolveClassIds(req.body.classes);
        } catch (classError) {
            return res.status(classError.statusCode || 400).json({
                message: classError.message,
            });
        }

        if (!identificationType) {
            return res.status(400).json({ message: 'Identification type is required' });
        }

        const normalizedIdType = normalizeIdType(identificationType);
        if (!isValidIdType(normalizedIdType)) {
            return res.status(400).json({
                message: `Identification type must be one of: ${ID_TYPES.join(', ')}`,
            });
        }

        const emailNormalized = email.toLowerCase().trim();

        if (await emailTaken(emailNormalized)) {
            return res.status(409).json({ message: 'A user with this email already exists' });
        }

        const uploaded = await uploadFiles(req.files);
        uploadedUrls.push(...Object.values(uploaded).filter(Boolean));

        if (!uploaded.picture) {
            await deleteFromCloudinaryMany(uploadedUrls);
            return res.status(400).json({ message: 'Teacher profile photo is required' });
        }
        const qualifications = [];
        for (let i = 0; i < 3; i++) {
            const document = uploaded[`qualification${i}`];
            if (document) {
                qualifications.push({
                    title: qualificationTitles[i] || '',
                    document,
                });
            }
        }

        if (qualifications.length < 1) {
            return res.status(400).json({
                message: 'At least one qualification document is required',
            });
        }

        if (!uploaded.idFront) {
            return res.status(400).json({ message: 'ID front document is required' });
        }

        if (
            needsIdBack(normalizedIdType) &&
            !uploaded.idBack
        ) {
            return res.status(400).json({ message: 'ID back document is required' });
        }

        const password = demoEnrollment ? ENV.DEMO_DEFAULT_PASSWORD : generatePassword();
        const hashedPassword = await bcrypt.hash(password, 10);

        const user = await UserModel.create({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: emailNormalized,
            password: hashedPassword,
            photo: uploaded.picture || '',
            contactInfo,
            address,
            socialMedia,
            gender: normalizeGender(gender),
            dateOfBirth: dateOfBirth || undefined,
            role: 'teacher',
            isActive: isActive === undefined ? true : isTrue(isActive),
        });
        createdUserId = user._id;

        const teacher = await TeacherModel.create({
            user: user._id,
            classes: classIds,
            qualifications,
            identification: {
                type: normalizedIdType,
                front: uploaded.idFront,
                back: uploaded.idBack || '',
            },
        });
        createdTeacherId = teacher._id;

        await syncTeacherClasses(teacher._id, [], classIds);

        uploadedUrls.length = 0;

        if (!demoEnrollment) {
            const mail = teacherCredentialsEmail({
                firstName: user.firstName,
                email: emailNormalized,
                password,
            });

            try {
                await mailer.sendEmail({
                    to: emailNormalized,
                    subject: mail.subject,
                    text: mail.text,
                    html: mail.html,
                });
            } catch (mailError) {
                console.error('Teacher credentials email failed:', mailError.message);
            }
        }

        const teacherData = await TeacherModel.findById(teacher._id).populate(teacherPopulate);

        res.status(201).json({
            message: demoEnrollment
                ? 'Teacher created in demo mode without sending a credential email'
                : 'Teacher created successfully',
            demoEnrollment,
            teacher: teacherData,
        });
    } catch (error) {
        if (createdTeacherId) {
            await TeacherModel.findByIdAndDelete(createdTeacherId).catch(() => {});
            await ClassModel.updateMany(
                { teachers: createdTeacherId },
                { $pull: { teachers: createdTeacherId } }
            ).catch(() => {});
        }
        if (createdUserId) {
            await UserModel.findByIdAndDelete(createdUserId).catch(() => {});
        }
        await deleteFromCloudinaryMany(uploadedUrls);
        next(error);
    }
};

const getTeachers = async (req, res, next) => {
    try {
        const { search, isActive } = req.query;
        const userIds = await findUserIds({ role: 'teacher', search, isActive });

        const teachers = await TeacherModel.find({ user: { $in: userIds } })
            .populate(teacherPopulate)
            .sort({ createdAt: -1 })
            .lean();

        const assignedCourses = await CourseModel.find({ courseTeachers: { $in: teachers.map((teacher) => teacher._id) } }).select('courseName courseTeachers').lean();
        const subjectsByTeacher = new Map(teachers.map((teacher) => [String(teacher._id), []]));
        for (const course of assignedCourses) {
            for (const teacherId of course.courseTeachers || []) {
                const subjects = subjectsByTeacher.get(String(teacherId));
                if (subjects && !subjects.includes(course.courseName)) subjects.push(course.courseName);
            }
        }
        const teachersWithSubjects = teachers.map((teacher) => ({ ...teacher, subjects: subjectsByTeacher.get(String(teacher._id)) || [] }));
        res.json({ count: teachersWithSubjects.length, teachers: teachersWithSubjects });
    } catch (error) {
        next(error);
    }
};

const getTeacherById = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid teacher ID' });
        }

        const teacher = await TeacherModel.findById(id).populate(teacherPopulate).lean();

        if (!teacher || !teacher.user || teacher.user.isDeleted) {
            return res.status(404).json({ message: 'Teacher not found' });
        }

        const assignedCourses = await CourseModel.find({ courseTeachers: teacher._id }).select('courseName').lean();
        res.json({ teacher: { ...teacher, subjects: assignedCourses.map((course) => course.courseName) } });
    } catch (error) {
        next(error);
    }
};

const updateTeacher = async (req, res, next) => {
    const uploadedUrls = [];

    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid teacher ID' });
        }

        const teacher = await TeacherModel.findById(id);
        if (!teacher) {
            return res.status(404).json({ message: 'Teacher not found' });
        }

        const user = await UserModel.findById(teacher.user);
        if (!user || user.isDeleted) {
            return res.status(404).json({ message: 'Teacher user account not found' });
        }

        const {
            firstName,
            lastName,
            email,
            password,
            isActive,
            identificationType,
            gender,
            dateOfBirth,
        } = req.body;

        const contactInfo = parseJson(req.body.contactInfo, null);
        const address = parseJson(req.body.address, null);
        const socialMedia = parseJson(req.body.socialMedia, null);
        const qualificationTitles = req.body.qualificationTitles
            ? parseJson(req.body.qualificationTitles, [])
            : null;
        const existingQualifications = req.body.existingQualifications
            ? parseJson(req.body.existingQualifications, [])
            : null;

        if (!firstName?.trim() || !lastName?.trim() || !email?.trim()) {
            return res.status(400).json({
                message: 'First name, last name, and email are required',
            });
        }

        if (!isValidEmail(email)) {
            return res.status(400).json({
                message: 'Please provide a valid teacher email address',
            });
        }

        let classIds;
        try {
            classIds = await resolveClassIds(req.body.classes);
        } catch (classError) {
            return res.status(classError.statusCode || 400).json({
                message: classError.message,
            });
        }

        const designatedClasses = await ClassModel.find({ classTeacher: teacher._id })
            .select('_id className')
            .lean();
        const nextClassIds = new Set(classIds.map(String));
        const removedDesignated = designatedClasses.filter(
            (classItem) => !nextClassIds.has(String(classItem._id)),
        );
        const deactivating = isActive !== undefined && !isTrue(isActive);
        if (removedDesignated.length || (deactivating && designatedClasses.length)) {
            const affected = deactivating ? designatedClasses : removedDesignated;
            return res.status(409).json({
                message:
                    'Reassign or clear the class-teacher designation before removing or deactivating this teacher for: ' +
                    affected.map((item) => item.className).join(', '),
            });
        }

        const emailNormalized = email.toLowerCase().trim();

        if (emailNormalized !== user.email && (await emailTaken(emailNormalized, user._id))) {
            return res.status(409).json({ message: 'A user with this email already exists' });
        }

        const uploaded = await uploadFiles(req.files);
        uploadedUrls.push(...Object.values(uploaded).filter(Boolean));
        const urlsToDelete = [];

        if (!uploaded.picture && !user.photo) {
            await deleteFromCloudinaryMany(uploadedUrls);
            return res.status(400).json({ message: 'Teacher profile photo is required' });
        }
        const hasQualificationFiles = ['qualification0', 'qualification1', 'qualification2'].some(
            (key) => uploaded[key]
        );

        if (qualificationTitles !== null || existingQualifications !== null || hasQualificationFiles) {
            const existing =
                existingQualifications ??
                teacher.qualifications.map((item) => ({
                    title: item.title,
                    document: item.document,
                }));
            const titles = qualificationTitles ?? existing.map((item) => item.title);
            const qualifications = [];

            for (let i = 0; i < 3; i++) {
                const newDocument = uploaded[`qualification${i}`];
                const oldDocument = existing[i]?.document;

                if (newDocument && oldDocument) {
                    urlsToDelete.push(oldDocument);
                }

                const document = newDocument || oldDocument;

                if (document) {
                    qualifications.push({
                        title: titles[i] || '',
                        document,
                    });
                }
            }

            if (qualifications.length < 1) {
                return res.status(400).json({
                    message: 'At least one qualification document is required',
                });
            }

            teacher.qualifications
                .map((item) => item.document)
                .filter(Boolean)
                .forEach((url) => {
                    if (!qualifications.some((item) => item.document === url)) {
                        urlsToDelete.push(url);
                    }
                });

            teacher.qualifications = qualifications;
        }

        const hasIdUpdate = identificationType || uploaded.idFront || uploaded.idBack;

        if (hasIdUpdate) {
            const type = normalizeIdType(
                identificationType || teacher.identification?.type || ''
            );

            if (identificationType && !isValidIdType(type)) {
                return res.status(400).json({
                    message: `Identification type must be one of: ${ID_TYPES.join(', ')}`,
                });
            }

            if (uploaded.idFront && teacher.identification?.front) {
                urlsToDelete.push(teacher.identification.front);
            }

            if (
                (uploaded.idBack || type === 'Passport') &&
                teacher.identification?.back
            ) {
                urlsToDelete.push(teacher.identification.back);
            }

            const front = uploaded.idFront || teacher.identification?.front || '';
            const back =
                type === 'Passport'
                    ? ''
                    : uploaded.idBack || teacher.identification?.back || '';

            if (!front) {
                return res.status(400).json({ message: 'ID front document is required' });
            }

            if (needsIdBack(type) && !back) {
                return res.status(400).json({ message: 'ID back document is required' });
            }

            teacher.identification = { type, front, back };
        }

        user.firstName = firstName.trim();
        user.lastName = lastName.trim();
        user.email = emailNormalized;

        if (password) {
            user.password = await bcrypt.hash(password, 10);
        }

        if (isActive !== undefined) {
            user.isActive = isTrue(isActive);
        }

        if (contactInfo) {
            user.contactInfo = normalizeContactInfo(contactInfo);
        }

        if (address) {
            user.address = normalizeAddress(address);
        }

        if (socialMedia) {
            user.socialMedia = normalizeSocialMedia(socialMedia);
        }

        if (gender !== undefined) {
            user.gender = normalizeGender(gender);
        }

        if (dateOfBirth !== undefined) {
            user.dateOfBirth = dateOfBirth || undefined;
        }

        if (uploaded.picture) {
            if (user.photo) urlsToDelete.push(user.photo);
            user.photo = uploaded.picture;
        }

        const previousClassIds = [...(teacher.classes || [])];
        teacher.classes = classIds;

        await Promise.all([user.save(), teacher.save()]);
        await syncTeacherClasses(teacher._id, previousClassIds, classIds);

        uploadedUrls.length = 0;
        await deleteFromCloudinaryMany(urlsToDelete);

        const teacherData = await TeacherModel.findById(teacher._id).populate(teacherPopulate);

        res.json({
            message: 'Teacher updated successfully',
            teacher: teacherData,
        });
    } catch (error) {
        await deleteFromCloudinaryMany(uploadedUrls);
        next(error);
    }
};

const setTeacherStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { isActive } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid teacher ID' });
        }

        if (isActive === undefined) {
            return res.status(400).json({ message: 'isActive is required' });
        }

        const teacher = await TeacherModel.findById(id);
        if (!teacher) {
            return res.status(404).json({ message: 'Teacher not found' });
        }

        const user = await UserModel.findById(teacher.user);
        if (!user || user.isDeleted) {
            return res.status(404).json({ message: 'Teacher not found' });
        }

        if (!isTrue(isActive)) {
            const designatedClasses = await ClassModel.find({ classTeacher: teacher._id })
                .select('className')
                .lean();
            if (designatedClasses.length) {
                return res.status(409).json({
                    message:
                        'Reassign or clear the class-teacher designation before deactivating this teacher: ' +
                        designatedClasses.map((item) => item.className).join(', '),
                });
            }
        }

        user.isActive = isTrue(isActive);
        await user.save();

        const teacherData = await TeacherModel.findById(id).populate(teacherPopulate);

        res.json({
            message: user.isActive
                ? 'Teacher unbanned successfully'
                : 'Teacher banned successfully',
            teacher: teacherData,
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    addTeacher,
    getTeachers,
    getTeacherById,
    updateTeacher,
    setTeacherStatus,
};
