const { Schema, model } = require('mongoose');

const cboLabAnnouncementSchema = new Schema(
    {
        labId: { type: Schema.Types.ObjectId, ref: 'CboLab', required: true },
        authorType: { type: String, enum: ['user', 'admin'], required: true },
        authorId: { type: Schema.Types.ObjectId, required: true },
        authorKey: { type: String, required: true },
        title: { type: String, required: true, trim: true, maxlength: 160 },
        body: { type: String, required: true, trim: true, maxlength: 4000 },
    },
    { timestamps: true },
);

cboLabAnnouncementSchema.index({ labId: 1, createdAt: -1 });

module.exports = model('CboLabAnnouncement', cboLabAnnouncementSchema);
