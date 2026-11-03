const {Schema, model} = require('mongoose');

const resultSchema = new Schema({
    student: {type: Schema.Types.ObjectId, ref: 'Student', required: true},
    marksObtained: {type: Number, required: true, min: 0},
    grade: {type: String, trim: true, default: ''},
    remarks: {type: String, trim: true, default: ''},
    isAbsent: {type: Boolean, default: false},
    updatedBy: {type: Schema.Types.ObjectId, ref: 'Teacher'},
    updatedAt: {type: Date},
    history: [{
        teacher: {type: Schema.Types.ObjectId, ref: 'Teacher'},
        changedAt: {type: Date, default: Date.now},
        previousMarks: {type: Number, default: null},
        marksObtained: {type: Number, default: null},
        previousAbsent: {type: Boolean, default: false},
        isAbsent: {type: Boolean, default: false},
        remarks: {type: String, trim: true, default: ''},
    }],
});

const examSchema = new Schema({
    title: {type: String, required: true, trim: true, maxlength: [100, 'Title cannot exceed 100 characters']},
    description: {type: String, trim: true, default: '', maxlength: [500, 'Description cannot exceed 500 characters']},
    subject: {type: String, required: true, trim: true},
    examType: {type: String, required: true, enum: ['midterm', 'final', 'quiz', 'unit_test', 'other'], default: 'other'},
    class: {type: Schema.Types.ObjectId, ref: 'Class', required: true},
    course: {type: Schema.Types.ObjectId, ref: 'Course', default: null},
    examSitting: {type: Schema.Types.ObjectId, ref: 'ExamSitting', default: null},
    teacher: {type: Schema.Types.ObjectId, ref: 'Teacher', required: true},
    students: [{type: Schema.Types.ObjectId, ref: 'Student'}],
    examDate: {type: Date, required: true},
    startTime: {type: String, trim: true, required: true},
    endTime: {type: String, trim: true, required: true},
    duration: {type: Number, required: true, min: 1},
    venue: {type: String, trim: true, default: ''},
    totalMarks: {type: Number, required: true, min: 0},
    passingMarks: {type: Number, required: true, min: 0},
    instructions: {type: String, trim: true, default: ''},
    status: {type: String, enum: ['scheduled', 'ongoing', 'completed', 'cancelled'], default: 'scheduled'},
    results: [resultSchema],
    isActive: {type: Boolean, default: true},
    deletedAt: {type: Date, default: null, expires: 60 * 60 * 24 * 90},
}, {timestamps: true});


const ExamModel = model('Exam', examSchema);
module.exports = ExamModel;
