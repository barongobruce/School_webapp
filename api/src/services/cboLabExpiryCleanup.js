const CboLab = require('../models/cboLab.model.js');
const CboLabMember = require('../models/cboLabMember.model.js');
const CboLabMessage = require('../models/cboLabMessage.model.js');
const CboLabTask = require('../models/cboLabTask.model.js');
const CboLabFile = require('../models/cboLabFile.model.js');
const CboLabAnnouncement = require('../models/cboLabAnnouncement.model.js');
const CboLabActivity = require('../models/cboLabActivity.model.js');
const { deleteFromCloudinaryManyStrict } = require('../middleware/multer.middleware.js');

const CLEANUP_INTERVAL_MS = 15 * 60 * 1000;
const BATCH_SIZE = 25;
let cleanupTimer;
let cleanupRunning = false;

const fourYearsAfter = (value) => {
    const createdAt = value ? new Date(value) : new Date();
    const expiresAt = new Date(createdAt);
    expiresAt.setFullYear(expiresAt.getFullYear() + 4);
    return expiresAt;
};

const backfillMissingExpiry = async () => {
    while (true) {
        const legacyLabs = await CboLab.find({ expiresAt: { $exists: false } })
            .select('_id createdAt')
            .limit(500)
            .lean();
        if (!legacyLabs.length) return;
        await CboLab.bulkWrite(legacyLabs.map((lab) => ({
            updateOne: {
                filter: { _id: lab._id, expiresAt: { $exists: false } },
                update: { $set: { expiresAt: fourYearsAfter(lab.createdAt) } },
            },
        })));
    }
};

const purgeExpiredLabs = async () => {
    while (true) {
        const expired = await CboLab.find({ expiresAt: { $lte: new Date() } })
            .select('_id')
            .sort({ expiresAt: 1 })
            .limit(BATCH_SIZE)
            .lean();
        if (!expired.length) return;

        for (const { _id: labId } of expired) {
            const storedFiles = await CboLabFile.find({ labId }).select('secureUrl').lean();
            await deleteFromCloudinaryManyStrict(storedFiles.map((file) => file.secureUrl));
            await Promise.all([
                CboLabMember.deleteMany({ labId }),
                CboLabMessage.deleteMany({ labId }),
                CboLabTask.deleteMany({ labId }),
                CboLabFile.deleteMany({ labId }),
                CboLabAnnouncement.deleteMany({ labId }),
                CboLabActivity.deleteMany({ labId }),
            ]);
            await CboLab.deleteOne({ _id: labId, expiresAt: { $lte: new Date() } });
            console.info(`Expired CBO-Lab ${String(labId)} and its associated data were removed.`);
        }
    }
};

const runCleanup = async () => {
    if (cleanupRunning) return;
    cleanupRunning = true;
    try {
        await backfillMissingExpiry();
        await purgeExpiredLabs();
    } catch (error) {
        console.error('CBO-Lab expiry cleanup failed; it will retry on the next run:', error.message);
    } finally {
        cleanupRunning = false;
    }
};

const startCboLabExpiryCleanup = async () => {
    await runCleanup();
    if (!cleanupTimer) {
        cleanupTimer = setInterval(runCleanup, CLEANUP_INTERVAL_MS);
        cleanupTimer.unref?.();
    }
};

module.exports = { startCboLabExpiryCleanup };
