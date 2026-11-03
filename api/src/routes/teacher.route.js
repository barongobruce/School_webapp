const { Router } = require('express');
const {
    getTeacherClasses,
    getTeacherCourses,
    getTeacherClassById,
    getTeacherGuardians,
    getTeacherGuardianById,
} = require('../controllers/teacher/teacher.controller');
const {
    createLesson,
    updateLesson,
    getTeacherLessons,
    getTeacherLessonById,
} = require('../controllers/teacher/lesson.controller');
const {
    createHomework,
    updateHomework,
    getTeacherHomeworks,
    getTeacherHomeworkById,
} = require('../controllers/teacher/homework.controller');
const {
    createExam,
    updateExam,
    getTeacherExams,
    getTeacherExamById,
    saveExamResults,
} = require('../controllers/teacher/exam.controller');
const { listExamSittings, createExamSitting, updateExamSittingBranding, updateStudentReportRemark } = require('../controllers/teacher/examSitting.controller');
const {
    getLessonAttendance,
    saveLessonAttendance,
    getTeacherAttendanceLessons,
} = require('../controllers/teacher/attendance.controller');
const {
    getTeacherTimetableForEditing,
    saveTimetableDraft,
    publishTimetable,
} = require('../controllers/teacher/timetable.controller');
const { protectTeacher } = require('../middleware/teacher.middleware');
const { listRecycleBin, setDeleted } = require('../controllers/teacher/recycleBin.controller');
const {
    handleLessonUpload,
    handleHomeworkUpload,
} = require('../middleware/multer.middleware');

const router = Router();

router.use(protectTeacher);
router.get('/recycle-bin', listRecycleBin);
router.delete('/recycle-bin/:type/:id', setDeleted);
router.patch('/recycle-bin/:type/:id/restore', setDeleted);

router.get('/classes', getTeacherClasses);
router.get('/courses', getTeacherCourses);
router.get('/classes/:id', getTeacherClassById);
router.get('/timetables/:classId', getTeacherTimetableForEditing);
router.put('/timetables/:classId', saveTimetableDraft);
router.post('/timetables/:classId/publish', publishTimetable);
router.get('/guardians', getTeacherGuardians);
router.get('/guardians/:id', getTeacherGuardianById);

router.get('/lessons', getTeacherLessons);
router.post('/lessons', handleLessonUpload, createLesson);
router.get('/lessons/:id', getTeacherLessonById);
router.patch('/lessons/:id', handleLessonUpload, updateLesson);

router.get('/homeworks', getTeacherHomeworks);
router.post('/homeworks', handleHomeworkUpload, createHomework);
router.get('/homeworks/:id', getTeacherHomeworkById);
router.patch('/homeworks/:id', handleHomeworkUpload, updateHomework);

router.get('/exams', getTeacherExams);
router.get('/exam-sittings', listExamSittings);
router.post('/exam-sittings', createExamSitting);
router.patch('/exam-sittings/:id/branding', updateExamSittingBranding);
router.put('/exam-sittings/:id/reports/:studentId/remarks', updateStudentReportRemark);
router.post('/exams', createExam);
router.get('/exams/:id', getTeacherExamById);
router.patch('/exams/:id', updateExam);
router.put('/exams/:id/results', saveExamResults);

router.get('/attendance/lessons', getTeacherAttendanceLessons);
router.get('/attendance/lessons/:lessonId', getLessonAttendance);
router.put('/attendance/lessons/:lessonId', saveLessonAttendance);

module.exports = router;
