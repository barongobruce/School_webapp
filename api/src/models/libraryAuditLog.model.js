const { Schema, model } = require('mongoose');

const libraryAuditLogSchema = new Schema({
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
	    action: { type: String, enum: ['book_created', 'book_updated', 'copies_added', 'copy_updated', 'issued', 'returned', 'transaction_corrected', 'transaction_cancelled', 'reminder_sent'], required: true },
    targetType: { type: String, required: true, maxlength: 80 },
    targetId: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, trim: true, maxlength: 1000, default: '' },
    details: { type: Schema.Types.Mixed, default: {} },
    occurredAt: { type: Date, required: true, default: Date.now },
}, { timestamps: false });
libraryAuditLogSchema.index({ occurredAt: -1 });
libraryAuditLogSchema.index({ targetType: 1, targetId: 1, occurredAt: -1 });
module.exports = model('LibraryAuditLog', libraryAuditLogSchema);
