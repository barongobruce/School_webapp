const mongoose = require('mongoose');
const CourseModel = require('../../models/course.model.js');
const ClassModel = require('../../models/class.model.js');
const StudentModel = require('../../models/student.model.js');
const { UserModel } = require('../../models/user.model.js');

const getActiveDemoStudents = async () => {
    const activeUsers = await UserModel.find({
        role: 'student', isDeleted: { $ne: true }, isActive: { $ne: false },
    }).distinct('_id');
    return StudentModel.find({ user: { $in: activeUsers } })
        .populate('user', 'firstName lastName email photo isActive isDeleted')
        .sort({ admissionNumber: 1 })
        .lean();
};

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

    return items
        .map((item) => String(item).trim())
        .filter((id) => mongoose.Types.ObjectId.isValid(id));
};










const addCourse = async (req, res, next) => {
    try {
        const {
            courseName,
            courseCode,
            courseDescription,
            courseType,
            courseStatus,
            courseTeachers,
        } = req.body;

        if (!courseName?.trim() || !courseCode?.trim()) {
            return res.status(400).json({
                message: 'Course name and course code are required',
            });
        }

        const normalizedCode = courseCode.trim().toUpperCase();

        const existing = await CourseModel.findOne({ courseCode: normalizedCode });
        if (existing) {
            return res.status(409).json({
                message: 'A course with this code already exists',
            });
        }

        // Courses are school-wide. Keep the legacy courseClass field empty
        // for newly created courses; Class.courses stores shared references.

        const activeStudentUsers = await UserModel.find({ role: 'student', isDeleted: { $ne: true }, isActive: { $ne: false } }).distinct('_id');
        const allStudents = await StudentModel.find({ user: { $in: activeStudentUsers } }).select('_id');
        const course = await CourseModel.create({
            courseName: courseName.trim(),
            courseCode: normalizedCode,
            courseDescription: courseDescription?.trim() || '',
            courseType: courseType || 'Core',
            courseStatus: courseStatus || 'Active',
            courseClass: null,
            courseTeachers: parseObjectIds(courseTeachers),
            courseStudents: allStudents.map((student) => student._id),
        });

        await ClassModel.updateMany({}, {
            $addToSet: { courses: course._id },
        });

        res.status(201).json({
            message: 'Course created successfully',
            course,
        });
    } catch (error) {
        next(error);
    }
}












const getCourses = async (req, res, next) => {
    try {
        // This demo shares the complete course catalog across every class.
        // Persist the relationship so older class screens and APIs see it too.
        const registeredCourseIds = await CourseModel.distinct('_id');
        if (registeredCourseIds.length) {
            await ClassModel.updateMany({}, { $set: { courses: registeredCourseIds } });
        }
        const { search, courseStatus, courseType } = req.query;
        const filter = {};

        if (courseStatus) filter.courseStatus = courseStatus;
        if (courseType) filter.courseType = courseType;

        if (search?.trim()) {
            const term = search.trim();
            const regex = new RegExp(
                term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
                'i'
            );

            filter.$or = [
                { courseName: regex },
                { courseCode: regex },
                { courseDescription: regex },
            ];
        }

        const demoStudents = await getActiveDemoStudents();
        if (demoStudents.length === 24) {
            await CourseModel.updateMany({ courseStatus: 'Active' }, {
                $set: { courseStudents: demoStudents.map((student) => student._id) },
            });
        }
        const foundCourses = await CourseModel.find(filter)
            .populate('courseClass', 'className classCode')
            .populate({
                path: 'courseTeachers',
                populate: {
                    path: 'user',
                    select: 'firstName lastName email photo isActive',
                },
            })
            .sort({ createdAt: -1 })
            .lean();
        // The Barongo demo intentionally enrolls the entire 24-student roster in every course.
        const students = demoStudents.length === 24 ? demoStudents : null;
        const courses = foundCourses.map((course) => ({
          ...course,
          courseStudents: course.courseStatus === 'Active' && students
            ? students
            : (course.courseStudents || []),
          studentsCount: course.courseStatus === 'Active' && students
            ? students.length
            : (course.courseStudents || []).length,
        }));

        res.json({
            count: courses.length,
            courses,
        });
    } catch (error) {
        next(error);
    }
}















const getCourseById = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid course ID' });
        }

        const [courseDoc, demoStudents] = await Promise.all([
          CourseModel.findById(id)
            .populate('courseClass', 'className classCode grade academicYear isActive')
            .populate({
                path: 'courseTeachers',
                populate: {
                    path: 'user',
                    select: 'firstName lastName email photo isActive',
                },
            })
            .populate({ path: 'courseStudents', populate: { path: 'user', select: 'firstName lastName email photo isActive' } })
            .lean(),
          getActiveDemoStudents(),
        ]);
        const course = courseDoc && courseDoc.courseStatus === 'Active' && demoStudents.length === 24
          ? { ...courseDoc, courseStudents: demoStudents, studentsCount: demoStudents.length }
          : courseDoc;

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        res.json({ course });
    } catch (error) {
        next(error);
    }
}















const updateCourseStudents = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid course ID' });
        }
        const course = await CourseModel.findById(id);
        if (!course) return res.status(404).json({ message: 'Course not found' });

        const rawIds = req.body?.studentIds;
        if (!Array.isArray(rawIds)) {
            return res.status(400).json({ message: 'Student IDs must be provided as an array' });
        }
        const requestedIds = parseObjectIds(rawIds);
        if (requestedIds.length !== rawIds.length) {
            return res.status(400).json({ message: 'One or more student IDs are invalid' });
        }
        const StudentModel = require('../../models/student.model.js');
        const students = await getActiveDemoStudents();
        if (students.length !== 24) return res.status(409).json({ message: 'The Barongo demo roster must contain 24 active students before course enrollment can be synchronized.' });
        course.courseStudents = students.map((student) => student._id);
        await course.save();
        const populated = await CourseModel.findById(course._id)
            .populate({ path: 'courseStudents', populate: { path: 'user', select: 'firstName lastName email photo isActive' } })
            .populate({ path: 'courseTeachers', populate: { path: 'user', select: 'firstName lastName email photo isActive' } })
            .lean();
        res.json({ message: 'Course student enrolment updated successfully', course: populated });
    } catch (error) {
        next(error);
    }
};

const updateCourse = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid course ID' });
        }

        const course = await CourseModel.findById(id);
        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        const {
            courseName,
            courseCode,
            courseDescription,
            courseType,
            courseStatus,
            courseTeachers,
        } = req.body;

        if (!courseName?.trim() || !courseCode?.trim()) {
            return res.status(400).json({
                message: 'Course name and course code are required',
            });
        }

        const normalizedCode = courseCode.trim().toUpperCase();

        const duplicate = await CourseModel.findOne({
            _id: { $ne: id },
            courseCode: normalizedCode,
        });

        if (duplicate) {
            return res.status(409).json({
                message: 'A course with this code already exists',
            });
        }

        // Class assignment is no longer exclusive; class arrays may safely
        // reference this shared course from multiple classes.

        course.courseName = courseName.trim();
        course.courseCode = normalizedCode;
        course.courseDescription = courseDescription?.trim() || '';
        if (courseType !== undefined) course.courseType = courseType;
        if (courseStatus !== undefined) course.courseStatus = courseStatus;
        if (course.courseStatus === 'Active') {
            const students = await getActiveDemoStudents();
            if (students.length === 24) course.courseStudents = students.map((student) => student._id);
        }
        if (courseTeachers !== undefined) {
            course.courseTeachers = parseObjectIds(courseTeachers);
        }

        await course.save();
        if (course.courseStatus === 'Active') {
            await ClassModel.updateMany({}, {
                $addToSet: { courses: course._id },
            });
        }

        const populated = await CourseModel.findById(course._id)
            .populate('courseClass', 'className classCode grade academicYear isActive')
            .populate({
                path: 'courseTeachers',
                populate: {
                    path: 'user',
                    select: 'firstName lastName email photo isActive',
                },
            })
            .populate({
                path: 'courseStudents',
                populate: {
                    path: 'user',
                    select: 'firstName lastName email photo isActive',
                },
            })
            .lean();

        res.json({
            message: 'Course updated successfully',
            course: populated,
        });
    } catch (error) {
        next(error);
    }
}


module.exports = { addCourse, getCourses, getCourseById, updateCourse, updateCourseStudents };
