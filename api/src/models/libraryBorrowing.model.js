const { Schema, model } = require('mongoose');

const libraryBorrowingSchema = new Schema({
    student: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    copy: { type: Schema.Types.ObjectId, ref: 'LibraryBookCopy', required: true, index: true },
    book: { type: Schema.Types.ObjectId, ref: 'LibraryBook', required: true },
    issuedAt: { type: Date, required: true, default: Date.now },
    dueAt: { type: Date, required: true, index: true },
    issuedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['borrowed', 'returned', 'cancelled'], default: 'borrowed', index: true },
    returnedAt: { type: Date, default: null },
    returnedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    returnCondition: { type: String, enum: ['good', 'damaged', 'other', null], default: null },
    returnNotes: { type: String, trim: true, maxlength: 1000, default: '' },
    studentNameAtIssue: { type: String, required: true },
    admissionNumberAtIssue: { type: String, default: '' },
    classNameAtIssue: { type: String, default: '' },
    bookTitleAtIssue: { type: String, required: true },
    copyCodeAtIssue: { type: String, required: true },
    corrections: [{
        actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        at: { type: Date, required: true, default: Date.now },
        reason: { type: String, required: true, trim: true, maxlength: 1000 },
        changes: { type: Schema.Types.Mixed, default: {} },
    }],
}, { timestamps: true });
libraryBorrowingSchema.index({ copy: 1, status: 1 });
libraryBorrowingSchema.index({ student: 1, issuedAt: -1 });
libraryBorrowingSchema.index({ status: 1, dueAt: 1 });
module.exports = model('LibraryBorrowing', libraryBorrowingSchema);
