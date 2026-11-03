const { Schema, model } = require('mongoose');

const examSittingSchema = new Schema({
    title: { type: String, required: true, trim: true, maxlength: 100 },
    class: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    academicYear: { type: String, trim: true, default: '' },
    term: { type: String, trim: true, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
    deletedAt: { type: Date, default: null, expires: 60 * 60 * 24 * 90 },
    schoolName: { type: String, trim: true, default: 'Barongo Academy', maxlength: 120 },
    motto: { type: String, trim: true, default: 'To the Uttermost', maxlength: 200 },
    logoUrl: { type: String, trim: true, default: '' },
    studentRemarks: [{
        student: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
        remarks: { type: String, trim: true, default: '', maxlength: 2000 },
        updatedBy: { type: Schema.Types.ObjectId, ref: 'Teacher' },
        updatedAt: { type: Date, default: Date.now },
    }],
}, { timestamps: true });

module.exports = model('ExamSitting', examSittingSchema);
