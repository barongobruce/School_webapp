const { Schema, model } = require('mongoose');

const cboLabTaskSchema = new Schema(
    {
        labId: { type: Schema.Types.ObjectId, ref: 'CboLab', required: true },
        title: { type: String, required: true, trim: true, maxlength: 160 },
        description: { type: String, trim: true, maxlength: 3000, default: '' },
        createdByKey: { type: String, required: true },
        assignedToMember: { type: Schema.Types.ObjectId, ref: 'CboLabMember', default: null },
        sourceMessageId: { type: Schema.Types.ObjectId, ref: 'CboLabMessage', default: null },
        dueAt: { type: Date, default: null },
        status: { type: String, enum: ['todo', 'in_progress', 'done'], default: 'todo' },
    },
    { timestamps: true },
);

cboLabTaskSchema.index({ labId: 1, status: 1, dueAt: 1 });
cboLabTaskSchema.index({ labId: 1, sourceMessageId: 1 });
cboLabTaskSchema.index({ assignedToMember: 1, status: 1 });

module.exports = model('CboLabTask', cboLabTaskSchema);
