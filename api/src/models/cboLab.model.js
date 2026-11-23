const { Schema, model } = require('mongoose');

const cboLabSchema = new Schema(
    {
        name: { type: String, required: true, trim: true, maxlength: 100 },
        description: { type: String, trim: true, maxlength: 2000, default: '' },
        purpose: {
            type: String,
            enum: ['Project', 'Research', 'Revision', 'Discussion', 'General Collaboration'],
            default: 'General Collaboration',
        },
        deadline: { type: Date, default: null },
        expiresAt: { type: Date, required: true },
        ownerUser: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        ownerKey: { type: String, required: true },
        status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
        joinCodeHash: { type: String, select: false },
        joinCodeCiphertext: { type: String, select: false },
        joinCodeExpiresAt: { type: Date, default: null },
        joinCodeRevokedAt: { type: Date, default: null },
        lastActivityAt: { type: Date, default: Date.now, index: true },
    },
    { timestamps: true },
);

cboLabSchema.index({ joinCodeHash: 1 }, { unique: true, sparse: true });
cboLabSchema.index({ expiresAt: 1 });
cboLabSchema.index({ ownerKey: 1, status: 1, lastActivityAt: -1 });
cboLabSchema.index({ status: 1, lastActivityAt: -1 });

module.exports = model('CboLab', cboLabSchema);
