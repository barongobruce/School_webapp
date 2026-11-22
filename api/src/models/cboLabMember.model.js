const { Schema, model } = require('mongoose');

const cboLabMemberSchema = new Schema(
    {
        labId: { type: Schema.Types.ObjectId, ref: 'CboLab', required: true },
        principalType: { type: String, enum: ['user', 'admin'], required: true },
        principalId: { type: Schema.Types.ObjectId, required: true },
        principalKey: { type: String, required: true },
        role: { type: String, enum: ['owner', 'member'], default: 'member' },
        lastReadAt: { type: Date, default: Date.now },
    },
    { timestamps: true },
);

cboLabMemberSchema.index({ labId: 1, principalKey: 1 }, { unique: true });
cboLabMemberSchema.index({ principalKey: 1, createdAt: -1 });
cboLabMemberSchema.index({ labId: 1, createdAt: 1 });

module.exports = model('CboLabMember', cboLabMemberSchema);
