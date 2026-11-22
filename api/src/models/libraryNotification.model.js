const { Schema, model } = require('mongoose');

const libraryNotificationSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    borrowing: { type: Schema.Types.ObjectId, ref: 'LibraryBorrowing', default: null },
    kind: { type: String, enum: ['issue', 'return', 'replacement_required', 'reminder', 'overdue', 'message'], required: true },
    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, required: true, maxlength: 1200 },
    sentAt: { type: Date, default: Date.now },
    readAt: { type: Date, default: null },
}, { timestamps: true });
libraryNotificationSchema.index({ user: 1, sentAt: -1 });
module.exports = model('LibraryNotification', libraryNotificationSchema);
