const mongoose = require('mongoose');
const ExamSitting = require('../../models/examSitting.model.js');
const ClassModel = require('../../models/class.model.js');
const { isAssignedClass } = require('../../utils/examAccess.js');

const classForTeacher = async (classId, teacher) => {
    if (!mongoose.Types.ObjectId.isValid(classId)) { const e = new Error('Invalid class ID'); e.statusCode = 400; throw e; }
    const item = await ClassModel.findById(classId).select('className classCode teachers classTeacher students academicYear').lean();
    if (!item) { const e = new Error('Class not found'); e.statusCode = 404; throw e; }
    if (!isAssignedClass(item, teacher)) { const e = new Error('Access denied. This class is not assigned to you.'); e.statusCode = 403; throw e; }
    return item;
};

const listExamSittings = async (req, res, next) => {
    try {
        let classIds;
        if (req.query.classId) {
            const classItem = await classForTeacher(req.query.classId, req.teacher);
            classIds = [classItem._id];
        } else {
            const assigned = await ClassModel.find({ $or: [{ teachers: req.teacher._id }, { classTeacher: req.teacher._id }] }).select('_id').lean();
            classIds = [...new Set([...(req.teacher.classes || []).map(String), ...assigned.map((item) => String(item._id))])];
        }
        const sittings = (await ExamSitting.find({ class: { $in: classIds }, deletedAt: null }).populate('class', 'className classCode').sort({ createdAt: -1 }).lean()).map((sitting) => ({ ...sitting, canDelete: String(sitting.createdBy) === String(req.teacher._id) }));
        res.json({ sittings });
    } catch (error) { if (error.statusCode) return res.status(error.statusCode).json({ message: error.message }); next(error); }
};

const createExamSitting = async (req, res, next) => {
    try {
        const { title, class: classId, academicYear, term } = req.body || {};
        if (!String(title || '').trim()) return res.status(400).json({ message: 'Exam sitting name is required.' });
        const classItem = await classForTeacher(classId, req.teacher);
        if (String(classItem.classTeacher || '') !== String(req.teacher._id)) {
            return res.status(403).json({ message: 'Only the assigned class teacher can create the class report book group. You can add results to the group once it is created.' });
        }
        const sitting = await ExamSitting.create({
            title: String(title).trim().slice(0, 100), class: classItem._id,
            academicYear: String(academicYear || classItem.academicYear || '').trim().slice(0, 30),
            term: String(term || '').trim().slice(0, 40), createdBy: req.teacher._id,
        });
        res.status(201).json({ sitting });
    } catch (error) { if (error.statusCode) return res.status(error.statusCode).json({ message: error.message }); next(error); }
};

const updateExamSittingBranding = async (req, res, next) => {
    try {
        const sitting = await ExamSitting.findById(req.params.id);
        if (!sitting) return res.status(404).json({ message: 'Exam sitting not found.' });
        await classForTeacher(sitting.class, req.teacher);
        for (const key of ['schoolName', 'motto', 'logoUrl']) {
            if (req.body?.[key] !== undefined) sitting[key] = String(req.body[key]).trim().slice(0, key === 'motto' ? 200 : 500);
        }
        await sitting.save();
        res.json({ sitting });
    } catch (error) { if (error.statusCode) return res.status(error.statusCode).json({ message: error.message }); next(error); }
};

const updateStudentReportRemark = async (req, res, next) => {
    try {
        const { id, studentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(studentId)) {
            return res.status(400).json({ message: 'Invalid report or student ID.' });
        }
        const sitting = await ExamSitting.findById(id);
        if (!sitting) return res.status(404).json({ message: 'Exam sitting not found.' });
        const classItem = await classForTeacher(sitting.class, req.teacher);
        if (!(classItem.students || []).some((student) => String(student) === String(studentId))) {
            return res.status(404).json({ message: 'Student is not in this class.' });
        }
        const remarks = String(req.body?.remarks || '').trim().slice(0, 2000);
        let entry = sitting.studentRemarks.find((item) => String(item.student) === String(studentId));
        if (!entry) {
            sitting.studentRemarks.push({ student: studentId, remarks, updatedBy: req.teacher._id, updatedAt: new Date() });
        } else {
            entry.remarks = remarks;
            entry.updatedBy = req.teacher._id;
            entry.updatedAt = new Date();
        }
        await sitting.save();
        res.json({ message: 'Teacher remark saved.', remarks });
    } catch (error) { if (error.statusCode) return res.status(error.statusCode).json({ message: error.message }); next(error); }
};

module.exports = { listExamSittings, createExamSitting, updateExamSittingBranding, updateStudentReportRemark };
