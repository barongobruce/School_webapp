const { Schema, model } = require('mongoose');

const cboLabNotificationSchema = new Schema({
    labId: { type: Schema.Types.ObjectId, ref: 'CboLab', required: true },
    recipientType: { type: String, enum: ['user', 'admin'], required: true },
    recipientId: { type: Schema.Types.ObjectId, required: true },
    recipientKey: { type: String, required: true },
    actorKey: { type: String, required: true },
    messageId: { type: Schema.Types.ObjectId, ref: 'CboLabMessage', required: true },
    kind: { type: String, enum: ['mention'], default: 'mention' },
    readAt: { type: Date, default: null },
}, { timestamps: true });

cboLabNotificationSchema.index({ recipientKey: 1, labId: 1, createdAt: -1 });
cboLabNotificationSchema.index({ recipientKey: 1, readAt: 1, createdAt: -1 });

module.exports = model('CboLabNotification', cboLabNotificationSchema);
