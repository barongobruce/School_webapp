const { Schema, model } = require('mongoose');

const reactionSchema = new Schema(
    {
        principalKey: { type: String, required: true },
        emoji: { type: String, required: true, maxlength: 8 },
        createdAt: { type: Date, default: Date.now },
    },
    { _id: false },
);

const cboLabMessageSchema = new Schema(
    {
        labId: { type: Schema.Types.ObjectId, ref: 'CboLab', required: true },
        authorType: { type: String, enum: ['user', 'admin'], required: true },
        authorId: { type: Schema.Types.ObjectId, required: true },
        authorKey: { type: String, required: true },
        content: { type: String, trim: true, maxlength: 5000, default: '' },
        replyTo: { type: Schema.Types.ObjectId, ref: 'CboLabMessage', default: null },
        mentions: [{ type: String, maxlength: 100 }],
        isPinned: { type: Boolean, default: false },
        pinnedAt: { type: Date, default: null },
        pinnedByKey: { type: String, default: null },
        fileIds: [{ type: Schema.Types.ObjectId, ref: 'CboLabFile' }],
        reactions: { type: [reactionSchema], default: [] },
        editedAt: { type: Date, default: null },
        deletedAt: { type: Date, default: null },
    },
    { timestamps: true },
);

cboLabMessageSchema.index({ labId: 1, createdAt: -1, _id: -1 });
cboLabMessageSchema.index({ authorKey: 1, createdAt: -1 });
cboLabMessageSchema.index({ labId: 1, isPinned: 1, createdAt: -1 });

module.exports = model('CboLabMessage', cboLabMessageSchema);
