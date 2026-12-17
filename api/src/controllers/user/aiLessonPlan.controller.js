const mongoose = require('mongoose');
const TeacherModel = require('../../models/teacher.model.js');
const ClassModel = require('../../models/class.model.js');
const CourseModel = require('../../models/course.model.js');
const AiLessonPlanModel = require('../../models/aiLessonPlan.model.js');
const ENV = require('../../config/env.js');

const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const cleanText = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const isValidId = (value) => mongoose.Types.ObjectId.isValid(value);
const errorResponse = (res, message, status = 400) => res.status(status).json({ message });

const validateGeneratedContent = (content, duration, requireReferenceFields = false) => {
    if (!content || typeof content !== 'object' || Array.isArray(content)) return false;
    const stages = content.lessonDevelopment;
    if (!Array.isArray(stages) || stages.length > 12 || (requireReferenceFields && stages.length < 2)) return false;
    const stageTotal = stages.reduce((sum, stage) => {
        if (!stage || typeof stage.stage !== 'string' || !stage.stage.trim()) return NaN;
        for (const key of ['teacherActivities', 'learnerActivities', 'teachingLearningResources', 'assessment']) {
            if (typeof stage[key] !== 'string' || !stage[key].trim()) return NaN;
        }
        if (!Number.isInteger(stage.durationMinutes) || stage.durationMinutes < 1) return NaN;
        return sum + stage.durationMinutes;
    }, 0);
    const hasSeparateDurations = Number.isInteger(content.introductionDurationMinutes) && content.introductionDurationMinutes > 0 &&
        Number.isInteger(content.conclusionDurationMinutes) && content.conclusionDurationMinutes > 0;
    const hasAnySeparateDuration = content.introductionDurationMinutes !== undefined || content.conclusionDurationMinutes !== undefined;
    const total = stageTotal + (hasSeparateDurations ? content.introductionDurationMinutes + content.conclusionDurationMinutes : 0);
    const hasReferenceFields =
        Array.isArray(content.learningResources) && content.learningResources.length > 0 &&
        typeof content.assessmentAsLearning === 'string' && content.assessmentAsLearning.trim() &&
        typeof content.assessmentOfLearning === 'string' && content.assessmentOfLearning.trim() &&
        typeof content.summaryStatement === 'string' && content.summaryStatement.trim();
    const optionalReferenceFieldsValid =
        (content.learningResources === undefined || (Array.isArray(content.learningResources) && content.learningResources.every((item) => typeof item === 'string'))) &&
        ['assessmentAsLearning', 'assessmentOfLearning', 'summaryStatement'].every((key) => content[key] === undefined || (typeof content[key] === 'string' && content[key].trim())) &&
        (!hasAnySeparateDuration || hasSeparateDurations);
    return total === duration &&
        ['specificLearningOutcomes', 'coreCompetencies', 'values', 'pcis', 'organisation', 'introduction', 'conclusion', 'extendedActivities', 'selfEvaluation'].every((key) => content[key] !== undefined) &&
        optionalReferenceFieldsValid && (!requireReferenceFields || (hasReferenceFields && hasSeparateDurations));
};

const requireTeacher = async (user) => {
    if (user?.role !== 'teacher') return null;
    return TeacherModel.findOne({ user: user._id }).select('_id classes').lean();
};

const getLessonPlanOptions = async (req, res, next) => {
    try {
        const teacher = await requireTeacher(req.user);
        if (!teacher) return errorResponse(res, 'Lesson Plans are available to teacher accounts only.', 403);
        const classes = await ClassModel.find({
            isActive: true,
            $or: [{ teachers: teacher._id }, { classTeacher: teacher._id }, { _id: { $in: teacher.classes || [] } }],
        }).select('_id className classCode grade courses').sort({ grade: 1, className: 1 }).lean();
        const classIds = classes.map((item) => item._id);
        const linkedCourseIds = classes.flatMap((item) => item.courses || []);
        const courses = classIds.length ? await CourseModel.find({
            courseStatus: 'Active',
            courseTeachers: teacher._id,
            $or: [{ courseClass: { $in: classIds } }, { _id: { $in: linkedCourseIds } }],
        }).select('_id courseName courseCode courseClass').sort({ courseName: 1 }).lean() : [];
        const byClass = new Map(classes.map((item) => [String(item._id), []]));
        for (const course of courses) {
            const match = classes.find((item) =>
                String(course.courseClass || '') === String(item._id) ||
                (item.courses || []).some((id) => String(id) === String(course._id)),
            );
            if (match) byClass.get(String(match._id)).push({ id: String(course._id), name: course.courseName, code: course.courseCode || '' });
        }
        return res.json({ classes: classes.map((item) => ({
            id: String(item._id), name: item.className, code: item.classCode || '', grade: item.grade,
            courses: byClass.get(String(item._id)) || [],
        })) });
    } catch (error) { next(error); }
};

const generateLessonPlan = async (req, res, next) => {
    try {
        const teacher = await requireTeacher(req.user);
        if (!teacher) return errorResponse(res, 'Lesson Plans are available to teacher accounts only.', 403);
        if (!ENV.AI_TUTOR_SERVICE_URL || !ENV.AI_TUTOR_SERVICE_TOKEN) {
            return errorResponse(res, 'AI Tutor is not configured yet.', 503);
        }
        const { classId, courseId } = req.body || {};
        const lessonDateText = cleanText(req.body?.lessonDate, 10);
        const strand = cleanText(req.body?.strand, 160);
        const subStrand = cleanText(req.body?.subStrand, 160);
        const typedSubject = cleanText(req.body?.subject, 100);
        const durationMinutes = Number(req.body?.durationMinutes);
        if (!isValidId(classId) || (courseId && !isValidId(courseId)) || !/^\d{4}-\d{2}-\d{2}$/.test(lessonDateText) || !strand || !subStrand || !Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 480) {
            return errorResponse(res, 'Choose a class and date, enter a subject, strand, sub-strand, and a duration from 1 to 480 minutes.');
        }
        const lessonDate = new Date(`${lessonDateText}T00:00:00.000Z`);
        if (Number.isNaN(lessonDate.getTime()) || lessonDate.toISOString().slice(0, 10) !== lessonDateText) {
            return errorResponse(res, 'Choose a valid lesson date.');
        }
        const dayOfWeek = dayNames[lessonDate.getUTCDay()];
        const authorizedClass = await ClassModel.findOne({
            _id: classId,
            isActive: true,
            $or: [{ teachers: teacher._id }, { classTeacher: teacher._id }, { _id: { $in: teacher.classes || [] } }],
        }).select('_id className grade classCode courses').lean();
        if (!authorizedClass) return errorResponse(res, 'This class is not assigned to you or is inactive.', 403);

        let course = null;
        if (courseId) {
            course = await CourseModel.findOne({
                _id: courseId,
                courseStatus: 'Active',
                courseTeachers: teacher._id,
                $or: [{ courseClass: classId }, { _id: { $in: authorizedClass.courses || [] } }],
            }).select('_id courseName courseClass').lean();
            if (!course) return errorResponse(res, 'That subject is not active or assigned to you for this class.', 403);
        }
        const subject = course?.courseName || typedSubject;
        if (!subject) return errorResponse(res, 'Enter or select a learning area (subject).');

        const payload = {
            subject,
            grade: authorizedClass.grade ? `Grade ${authorizedClass.grade}` : authorizedClass.className,
            strand,
            sub_strand: subStrand,
            lesson_date: lessonDateText,
            day_of_week: dayOfWeek,
            duration_minutes: durationMinutes,
            language: ['English', 'Kiswahili', 'Sheng'].includes(req.body?.language) ? req.body.language : 'English',
            teacher_name: `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim(),
        };
        const response = await fetch(`${ENV.AI_TUTOR_SERVICE_URL.replace(/\/$/, '')}/internal/lesson-plan`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ENV.AI_TUTOR_SERVICE_TOKEN}` },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(120000),
        });
        if (!response.ok) return errorResponse(res, 'The lesson plan could not be generated. Please try again.', 502);
        const data = await response.json();
        if (!validateGeneratedContent(data.result, durationMinutes, true)) {
            return errorResponse(res, 'The generated lesson plan was incomplete or its stages did not match the lesson duration. Please generate it again.', 502);
        }
        const saved = await AiLessonPlanModel.create({
            teacher: req.user._id,
            class: classId,
            course: course?._id || null,
            lessonDate,
            dayOfWeek,
            scheduledStartTime: '',
            scheduledEndTime: '',
            durationMinutes,
            subject,
            grade: payload.grade,
            strand,
            subStrand,
            content: data.result,
        });
        return res.status(201).json({ lessonPlan: serialize(saved, authorizedClass.className) });
    } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError') return errorResponse(res, 'AI Tutor is taking too long. Please try again.', 504);
        if (error.name === 'TypeError') return errorResponse(res, 'AI Tutor is temporarily unavailable. Please try again.', 502);
        next(error);
    }
};

const serialize = (plan, className = '') => ({
    id: String(plan._id),
    classId: String(plan.class?._id || plan.class),
    className: className || plan.class?.className || '',
    subject: plan.subject,
    grade: plan.grade,
    strand: plan.strand,
    subStrand: plan.subStrand,
    lessonDate: plan.lessonDate,
    dayOfWeek: plan.dayOfWeek,
    startTime: plan.scheduledStartTime || '',
    endTime: plan.scheduledEndTime || '',
    durationMinutes: plan.durationMinutes,
    content: plan.content,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
});

const getLessonPlans = async (req, res, next) => {
    try {
        if (req.user?.role !== 'teacher') return errorResponse(res, 'Lesson Plans are available to teacher accounts only.', 403);
        const plans = await AiLessonPlanModel.find({ teacher: req.user._id }).populate('class', 'className').sort({ createdAt: -1 }).limit(50).lean();
        return res.json({ lessonPlans: plans.map(serialize) });
    } catch (error) { next(error); }
};

const updateLessonPlan = async (req, res, next) => {
    try {
        if (req.user?.role !== 'teacher') return errorResponse(res, 'Lesson Plans are available to teacher accounts only.', 403);
        if (!isValidId(req.params.id)) return errorResponse(res, 'Invalid lesson plan ID.');
        const plan = await AiLessonPlanModel.findOne({ _id: req.params.id, teacher: req.user._id });
        if (!plan) return errorResponse(res, 'Saved lesson plan not found.', 404);
        if (!validateGeneratedContent(req.body?.content, plan.durationMinutes)) return errorResponse(res, 'Lesson stages must remain complete and add up to the lesson duration.');
        plan.content = req.body.content;
        await plan.save();
        return res.json({ lessonPlan: serialize(plan) });
    } catch (error) { next(error); }
};

module.exports = { getLessonPlanOptions, generateLessonPlan, getLessonPlans, updateLessonPlan };
