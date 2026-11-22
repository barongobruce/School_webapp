const { Schema, model } = require('mongoose');

const libraryBookSchema = new Schema({
    title: { type: String, required: true, trim: true, maxlength: 240 },
    normalizedTitle: { type: String, required: true, lowercase: true, trim: true },
    authors: [{ type: String, trim: true, maxlength: 120 }],
    publisher: { type: String, trim: true, maxlength: 160, default: '' },
    subject: { type: String, trim: true, maxlength: 100, default: '' },
    classes: [{ type: Schema.Types.ObjectId, ref: 'Class' }],
    edition: { type: String, trim: true, maxlength: 80, default: '' },
    isbn: { type: String, trim: true, maxlength: 32, default: '' },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    coverImage: { type: String, trim: true, maxlength: 800, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    isArchived: { type: Boolean, default: false },
}, { timestamps: true });
libraryBookSchema.index({ normalizedTitle: 1, edition: 1, publisher: 1 });
libraryBookSchema.index({ subject: 1, isArchived: 1, createdAt: -1 });
libraryBookSchema.index({ title: 'text', authors: 'text', subject: 'text', publisher: 'text' });
module.exports = model('LibraryBook', libraryBookSchema);
