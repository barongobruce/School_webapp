const ExamModel = require('../../models/exam.model.js');
const ExamSittingModel = require('../../models/examSitting.model.js');
const CourseModel = require('../../models/course.model.js');
const {
    assertValidObjectId,
    resolveAccessContext,
    serializeExam,
    examPopulate,
    buildExamVisibilityQuery,
    canAccessExam,
    loadClassStudents,
    buildResultsRoster,
    summarizeResults,
    resolveExamStudentScope,
    filterRosterByScope,
    gradeFromPercent,
} = require('../../utils/examAccess.js');

const getMyExams = async (req, res, next) => {
    try {
        const context = await resolveAccessContext(req.user);
        const query = buildExamVisibilityQuery(context);

        if (query._id === null) {
            return res.json({ count: 0, exams: [] });
        }

        const exams = await ExamModel.find(query)
            .populate(examPopulate)
            .sort({ examDate: 1, startTime: 1 })
            .lean();

        const serialized = exams.map((exam) => {
            const item = serializeExam(exam);
            delete item.results;
            delete item.students;
            return item;
        });

        res.json({
            count: serialized.length,
            exams: serialized,
        });
    } catch (error) {
        next(error);
    }
};

const getMyExamById = async (req, res, next) => {
    try {
        const { id } = req.params;
        assertValidObjectId(id, 'exam ID');

        const context = await resolveAccessContext(req.user);
        const exam = await ExamModel.findOne({
            _id: id,
            isActive: true,
        })
            .populate(examPopulate)
            .lean();

        if (!exam || !canAccessExam(exam, context)) {
            return res.status(404).json({ message: 'Exam not found' });
        }

        const classId = exam.class?._id || exam.class;
        const students = await loadClassStudents(classId, exam.course?._id || exam.course);
        const fullRoster = buildResultsRoster(exam, students);
        const scope = await resolveExamStudentScope(req.user, context);
        const results = filterRosterByScope(fullRoster, scope);

        const serialized = serializeExam(exam);
        delete serialized.results;
        delete serialized.students;

        res.json({
            exam: serialized,
            results,
            resultsSummary: summarizeResults(results),
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ message: error.message });
        }
        next(error);
    }
};

const getExamSittingReport = async (req, res, next) => {
    try {
        const { id } = req.params;
        assertValidObjectId(id, 'exam sitting ID');
        const context = await resolveAccessContext(req.user);
        const sitting = await ExamSittingModel.findById(id).populate({
            path: 'class',
            select: 'className classCode grade academicYear courses',
            populate: { path: 'courses', select: 'courseName courseCode courseStatus courseClass courseStudents' },
        }).lean();
        if (!sitting || !context.classIds.includes(String(sitting.class?._id || sitting.class))) {
            return res.status(404).json({ message: 'Report book not found.' });
        }
        const exams = await ExamModel.find({ examSitting: sitting._id, isActive: true }).populate(examPopulate).sort({ subject: 1 }).lean();
        const students = await loadClassStudents(sitting.class?._id || sitting.class);
        const courseIds = (sitting.class?.courses || []).map((course) => course?._id || course).filter(Boolean);
        const courses = await CourseModel.find({
            courseStatus: 'Active',
            $or: [
                { _id: { $in: courseIds } },
                { courseClass: sitting.class?._id || sitting.class },
            ],
        }).select('courseName courseCode courseStatus courseClass courseStudents').sort({ courseName: 1 }).lean();
        const scope = await resolveExamStudentScope(req.user, context);
        const reports = [];
        for (const student of students) {
            const studentId = String(student._id);
            if (scope.mode !== 'all' && !scope.studentIds?.map(String).includes(studentId)) continue;
            const enrolledCourses = courses.filter((course) =>
                (course.courseStudents || []).some((courseStudentId) => String(courseStudentId) === studentId)
            );
            const matchedExamIds = new Set();
            const subjects = enrolledCourses.map((course) => {
                const exam = exams.find((item) => String(item.course?._id || item.course || '') === String(course._id)) ||
                    exams.find((item) => !item.course && String(item.subject || '').trim().toLowerCase() === String(course.courseName || '').trim().toLowerCase());
                if (exam) matchedExamIds.add(String(exam._id));
                const row = exam?.results?.find((result) => String(result.student?._id || result.student) === studentId);
                return {
                    subject: course.courseName,
                    marksObtained: row && !row.isAbsent ? Number(row.marksObtained) : null,
                    totalMarks: exam ? Number(exam.totalMarks) || 0 : null,
                    grade: row?.grade || '',
                    remarks: row?.remarks || '',
                    isAbsent: Boolean(row?.isAbsent),
                    hasResult: Boolean(row),
                };
            });
            const standaloneExams = exams.filter((exam) => !exam.course && !matchedExamIds.has(String(exam._id)));
            for (const exam of standaloneExams) {
                const row = (exam.results || []).find((result) => String(result.student?._id || result.student) === studentId);
                const marks = row && !row.isAbsent ? Number(row.marksObtained) : null;
                subjects.push({ subject: exam.subject, marksObtained: marks, totalMarks: Number(exam.totalMarks) || 0, grade: row?.grade || '', remarks: row?.remarks || '', isAbsent: Boolean(row?.isAbsent), hasResult: Boolean(row) });
            }
            const recorded = subjects.filter((item) => item.hasResult);
            const totalMarks = recorded.reduce((sum, item) => sum + (item.isAbsent ? 0 : Number(item.marksObtained) || 0), 0);
            const possibleMarks = recorded.reduce((sum, item) => sum + item.totalMarks, 0);
            const percentage = possibleMarks ? Math.round((totalMarks / possibleMarks) * 1000) / 10 : null;
            const overallRemark = (sitting.studentRemarks || []).find((item) => String(item.student) === studentId);
            reports.push({ studentId, admissionNumber: student.admissionNumber || '', name: student.user ? `${student.user.firstName || ''} ${student.user.lastName || ''}`.trim() : 'Student', photo: student.user?.photo || '', className: sitting.class?.className || '', subjects, subjectCount: subjects.length, recordedSubjectCount: recorded.length, totalMarks, possibleMarks, percentage, meanGrade: percentage == null ? '' : gradeFromPercent(percentage), teacherRemarks: overallRemark?.remarks || '', teacherRemarkUpdatedAt: overallRemark?.updatedAt || null });
        }
        const sittingForReport = { ...sitting };
        delete sittingForReport.studentRemarks;
        sittingForReport.class = {
            _id: sitting.class?._id || sitting.class,
            className: sitting.class?.className || '',
            classCode: sitting.class?.classCode || '',
            grade: sitting.class?.grade ?? null,
            academicYear: sitting.class?.academicYear || '',
        };
        res.json({ sitting: sittingForReport, exams: exams.map((exam) => ({ id: String(exam._id), title: exam.title, subject: exam.subject, totalMarks: exam.totalMarks })), reports });
    } catch (error) { if (error.statusCode) return res.status(error.statusCode).json({ message: error.message }); next(error); }
};

module.exports = {
    getMyExams,
    getMyExamById,
    getExamSittingReport,
};
