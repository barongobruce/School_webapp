const { Schema, model } = require('mongoose');

const libraryBookCopySchema = new Schema({
    book: { type: Schema.Types.ObjectId, ref: 'LibraryBook', required: true, index: true },
    copyCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 64 },
    status: { type: String, enum: ['available', 'borrowed', 'lost', 'damaged'], default: 'available', index: true },
    condition: { type: String, enum: ['good', 'damaged', 'other'], default: 'good' },
    conditionNotes: { type: String, trim: true, maxlength: 500, default: '' },
    addedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
libraryBookCopySchema.index({ copyCode: 1 }, { unique: true });
libraryBookCopySchema.index({ book: 1, status: 1 });
module.exports = model('LibraryBookCopy', libraryBookCopySchema);
