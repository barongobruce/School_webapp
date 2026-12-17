const { Schema, model } = require('mongoose');

const lessonStageSchema = new Schema({
    stage: { type: String, required: true, trim: true, maxlength: 100 },
    teacherActivities: { type: String, required: true, trim: true, maxlength: 3000 },
    learnerActivities: { type: String, required: true, trim: true, maxlength: 3000 },
    assessment: { type: String, required: true, trim: true, maxlength: 1500 },
    durationMinutes: { type: Number, required: true, min: 1, max: 480 },
}, { _id: false });

const lessonPlanSchema = new Schema({
    teacher: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    school: { type: Schema.Types.ObjectId, default: null },
    class: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
    timetable: { type: Schema.Types.ObjectId, ref: 'Timetable', default: null },
    timetableEntry: { type: Schema.Types.ObjectId, default: null },
    lessonDate: { type: Date, required: true },
    dayOfWeek: { type: String, required: true },
    scheduledStartTime: { type: String, default: '' },
    scheduledEndTime: { type: String, default: '' },
    durationMinutes: { type: Number, required: true, min: 1, max: 480 },
    subject: { type: String, required: true, trim: true, maxlength: 100 },
    grade: { type: String, default: '', trim: true, maxlength: 50 },
    strand: { type: String, required: true, trim: true, maxlength: 160 },
    subStrand: { type: String, required: true, trim: true, maxlength: 160 },
    content: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true });

lessonPlanSchema.index({ teacher: 1, createdAt: -1 });
module.exports = model('AiLessonPlan', lessonPlanSchema);
