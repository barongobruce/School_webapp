const { Schema, model } = require('mongoose');

const cboLabActivitySchema = new Schema(
    {
        labId: { type: Schema.Types.ObjectId, ref: 'CboLab', required: true },
        type: { type: String, required: true, maxlength: 40 },
        actorKey: { type: String, default: null, maxlength: 80 },
        summary: { type: String, required: true, trim: true, maxlength: 300 },
        resourceId: { type: Schema.Types.ObjectId, default: null },
    },
    { timestamps: { createdAt: true, updatedAt: false } },
);

cboLabActivitySchema.index({ labId: 1, createdAt: -1 });
cboLabActivitySchema.index({ actorKey: 1, createdAt: -1 });

module.exports = model('CboLabActivity', cboLabActivitySchema);
