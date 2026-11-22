const { Schema, model } = require('mongoose');

const cboLabFileSchema = new Schema(
    {
        labId: { type: Schema.Types.ObjectId, ref: 'CboLab', required: true },
        uploadedByType: { type: String, enum: ['user', 'admin'], required: true },
        uploadedById: { type: Schema.Types.ObjectId, required: true },
        uploadedByKey: { type: String, required: true },
        fileName: { type: String, required: true, trim: true, maxlength: 255 },
        mimeType: { type: String, required: true, maxlength: 120 },
        size: { type: Number, required: true, min: 1 },
        secureUrl: { type: String, required: true, maxlength: 1000 },
        publicId: { type: String, required: true, maxlength: 500 },
        resourceType: { type: String, enum: ['image', 'raw'], required: true },
    },
    { timestamps: true },
);

cboLabFileSchema.index({ labId: 1, createdAt: -1 });
cboLabFileSchema.index({ uploadedByKey: 1, createdAt: -1 });

module.exports = model('CboLabFile', cboLabFileSchema);
