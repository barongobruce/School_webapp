const crypto = require('crypto');
const mongoose = require('mongoose');
const ENV = require('../config/env.js');
const CboLab = require('../models/cboLab.model.js');
const CboLabMember = require('../models/cboLabMember.model.js');
const CboLabMessage = require('../models/cboLabMessage.model.js');
const CboLabTask = require('../models/cboLabTask.model.js');
const CboLabNotification = require('../models/cboLabNotification.model.js');
const CboLabFile = require('../models/cboLabFile.model.js');
const CboLabAnnouncement = require('../models/cboLabAnnouncement.model.js');
const CboLabActivity = require('../models/cboLabActivity.model.js');
const { UserModel } = require('../models/user.model.js');
const AdminModel = require('../models/admin.model.js');
const {
    uploadFileList,
    deleteFromCloudinaryMany,
    deleteFromCloudinaryManyStrict,
    getCloudinaryMeta,
} = require('../middleware/multer.middleware.js');
const { cboLabEvents, emitLabEvent } = require('../services/cboLabEvents.js');

const PURPOSES = ['Project', 'Research', 'Revision', 'Discussion', 'General Collaboration'];
const TASK_STATES = ['todo', 'in_progress', 'done'];
const REACTIONS = ['👍', '❤️', '😂', '🎉', '🙏'];
const JOIN_ATTEMPTS = new Map();
const CODE_TTL_DAYS = 30;
const MAX_JOIN_ATTEMPTS = 10;
const JOIN_WINDOW_MS = 15 * 60 * 1000;
const joinAttemptCleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, attempt] of JOIN_ATTEMPTS) {
        if (attempt.resetAt <= now) JOIN_ATTEMPTS.delete(key);
    }
}, JOIN_WINDOW_MS);
joinAttemptCleanup.unref?.();

const fail = (res, status, message) => res.status(status).json({ message });
const isValidId = (value) => mongoose.Types.ObjectId.isValid(String(value || ''));
const codeHash = (value) => crypto.createHash('sha256').update(String(value).trim().toUpperCase()).digest('hex');
const inviteEncryptionKey = () => {
    if (!ENV.JWT_SECRET) throw new Error('JWT_SECRET is required to protect Lab invite codes.');
    return crypto.createHash('sha256').update('cbo-lab-invite-code-v1\0').update(ENV.JWT_SECRET).digest();
};
const encryptInviteCode = (value) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', inviteEncryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
};
const decryptInviteCode = (value) => {
    const [version, iv, tag, encrypted] = String(value || '').split('.');
    if (version !== 'v1' || !iv || !tag || !encrypted) throw new Error('Stored Lab invite code is invalid.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', inviteEncryptionKey(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8');
};
const makeJoinCode = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from(crypto.randomBytes(8), (byte) => alphabet[byte & 31]).join('');
};
const makePrincipal = (req) => {
    if (req.user) {
        return {
            type: 'user',
            id: req.user._id,
            key: `user:${String(req.user._id)}`,
            role: req.user.role,
            name: `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim() || req.user.email || 'School user',
            photo: req.user.photo || '',
        };
    }
    if (req.admin) {
        return {
            type: 'admin',
            id: req.admin._id,
            key: `admin:${String(req.admin._id)}`,
            role: req.admin.role || 'admin',
            name: `${req.admin.firstName || ''} ${req.admin.lastName || ''}`.trim() || req.admin.email || 'Administrator',
            photo: req.admin.photo || '',
        };
    }
    return null;
};
const activeLabFilter = { status: 'active' };

const getPrincipalRecord = async (type, id) => {
    if (type === 'admin') {
        return AdminModel.findById(id).select('firstName lastName email photo role isActive').lean();
    }
    return UserModel.findById(id).select('firstName lastName email photo role isActive isDeleted').lean();
};

const principalLabel = (record) => ({
    name: record ? `${record.firstName || ''} ${record.lastName || ''}`.trim() || record.email || 'School user' : 'Unavailable account',
    photo: record?.photo || '',
    email: record?.email || '',
});

const loadPrincipalLabels = async (principals = []) => {
    const idsByType = { user: [], admin: [] };
    for (const item of principals) {
        if (item?.principalType && item?.principalId && idsByType[item.principalType]) {
            idsByType[item.principalType].push(item.principalId);
        }
    }
    const [users, admins] = await Promise.all([
        idsByType.user.length ? UserModel.find({ _id: { $in: idsByType.user } }).select('firstName lastName email photo isDeleted').lean() : [],
        idsByType.admin.length ? AdminModel.find({ _id: { $in: idsByType.admin } }).select('firstName lastName email photo').lean() : [],
    ]);
    const map = new Map();
    for (const record of users) map.set(`user:${String(record._id)}`, principalLabel(record));
    for (const record of admins) map.set(`admin:${String(record._id)}`, principalLabel(record));
    return map;
};

const withOwner = async (lab) => {
    const owner = await getPrincipalRecord('user', lab.ownerUser);
    return {
        id: String(lab._id),
        name: lab.name,
        description: lab.description || '',
        purpose: lab.purpose,
        deadline: lab.deadline || null,
        expiresAt: lab.expiresAt || null,
        status: lab.status,
        ownerKey: lab.ownerKey,
        owner: principalLabel(owner),
        lastActivityAt: lab.lastActivityAt || lab.updatedAt,
        createdAt: lab.createdAt,
        joinCodeExpiresAt: lab.joinCodeExpiresAt || null,
        joinCodeRevokedAt: lab.joinCodeRevokedAt || null,
    };
};

const getAccess = async (labId, principal, { allowAdminOversight = false, requireMember = false } = {}) => {
    if (!isValidId(labId)) return { error: { status: 400, message: 'Invalid lab ID.' } };
    const lab = await CboLab.findById(labId).lean();
    if (!lab) return { error: { status: 404, message: 'Lab not found.' } };
    if (lab.expiresAt && new Date(lab.expiresAt).getTime() <= Date.now()) return { error: { status: 404, message: 'Lab not found.' } };
    const member = await CboLabMember.findOne({ labId: lab._id, principalKey: principal.key }).lean();
    const oversight = principal.type === 'admin' && allowAdminOversight;
    if (requireMember && !member) return { error: { status: 403, message: 'Join this Lab with its code to participate.' } };
    if (!member && !oversight) return { error: { status: 403, message: 'You are not a member of this Lab.' } };
    return { lab, member, oversight };
};

const canManage = (lab, principal) => principal.type === 'admin' || lab.ownerKey === principal.key;
const getThreadRoot = async (message, labId) => {
    let current = message;
    let depth = 0;
    while (current?.replyTo && depth < 20) {
        current = await CboLabMessage.findOne({ _id: current.replyTo, labId }).lean();
        if (!current) return null;
        depth += 1;
    }
    return current;
};
const activitySummary = (event) => {
    if (event.type === 'message') return event.message?.attachments?.length && !event.message?.content
        ? `Shared ${event.message.attachments.length} file(s).`
        : `New message: ${String(event.message?.content || '').slice(0, 180)}`;
    if (event.type === 'message_updated') return 'A message was edited.';
    if (event.type === 'message_pinned') return 'An important message was pinned.';
    if (event.type === 'message_unpinned') return 'A message was unpinned.';
    if (event.type === 'message_removed') return 'A message was removed.';
    if (event.type === 'task_created') return `Task added: ${event.task?.title || 'New task'}`;
    if (event.type === 'task_updated') return 'A task was updated.';
    if (event.type === 'announcement') return `Announcement: ${event.announcement?.title || 'New announcement'}`;
    if (event.type === 'files_added') return `${event.files?.length || 1} file(s) shared.`;
    if (event.type === 'file_removed') return 'A shared file was removed.';
    if (event.type === 'member_joined') return 'A member joined the Lab.';
    if (event.type === 'member_removed') return 'A member was removed from the Lab.';
    if (event.type === 'member_left') return 'A member left the Lab.';
    if (event.type === 'lab_updated') return 'Lab details were updated.';
    if (event.type === 'lab_status') return `Lab ${event.status || 'updated'}.`;
    return 'Lab activity updated.';
};
const touchLab = async (labId, event) => {
    const lastActivityAt = new Date();
    await CboLab.updateOne({ _id: labId }, { $set: { lastActivityAt } });
    const actorKey = event.actorKey || event.principalKey || event.message?.authorKey || event.announcement?.authorKey || event.files?.[0]?.uploadedByKey || null;
    const resourceId = event.message?.id || event.task?.id || event.taskId || event.announcement?.id || event.fileId || null;
    try {
        await CboLabActivity.create({ labId, type: event.type, actorKey, summary: activitySummary(event), resourceId });
    } catch (error) {
        console.error('CBO-Lab activity write failed:', error.message);
    }
    emitLabEvent(labId, event);
};

const serializeMessages = async (messages = []) => {
    const messageIds = messages.map((message) => message._id);
    const [authors, files, replyCounts] = await Promise.all([
        loadPrincipalLabels(messages.map((message) => ({ principalType: message.authorType, principalId: message.authorId }))),
        CboLabFile.find({ _id: { $in: messages.flatMap((message) => message.fileIds || []) } })
            .select('fileName mimeType size createdAt').lean(),
        CboLabMessage.aggregate([
            { $match: { replyTo: { $in: messageIds }, deletedAt: null } },
            { $group: { _id: '$replyTo', count: { $sum: 1 } } },
        ]),
    ]);
    const fileMap = new Map(files.map((file) => [String(file._id), file]));
    const replyCountMap = new Map(replyCounts.map((item) => [String(item._id), item.count]));
    return messages.map((message) => ({
        id: String(message._id),
        content: message.deletedAt ? 'This message was removed.' : message.content,
        authorKey: message.authorKey,
        author: authors.get(message.authorKey) || { name: 'Unavailable account', photo: '' },
        replyTo: message.replyTo ? String(message.replyTo) : null,
        replyCount: replyCountMap.get(String(message._id)) || 0,
        mentions: message.mentions || [],
        isPinned: Boolean(message.isPinned),
        pinnedAt: message.pinnedAt || null,
        fileIds: (message.fileIds || []).map(String),
        attachments: message.deletedAt ? [] : (message.fileIds || []).map((id) => {
            const file = fileMap.get(String(id));
            return file ? { id: String(file._id), fileName: file.fileName, mimeType: file.mimeType, size: file.size, createdAt: file.createdAt } : null;
        }).filter(Boolean),
        reactions: message.reactions || [],
        editedAt: message.editedAt || null,
        deleted: Boolean(message.deletedAt),
        createdAt: message.createdAt,
        updatedAt: message.updatedAt,
    }));
};

const serializeMembers = async (members = []) => {
    const labels = await loadPrincipalLabels(members);
    return members.map((member) => ({
        id: String(member._id),
        principalKey: member.principalKey,
        principalType: member.principalType,
        role: member.role,
        person: labels.get(member.principalKey) || { name: 'Unavailable account', photo: '' },
        joinedAt: member.createdAt,
        lastReadAt: member.lastReadAt,
    }));
};

const getMyLabs = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const members = await CboLabMember.find({ principalKey: principal.key })
            .sort({ createdAt: -1 })
            .populate({ path: 'labId', select: 'name description purpose deadline expiresAt status ownerUser ownerKey lastActivityAt createdAt updatedAt' })
            .lean();
        const search = String(req.query.search || '').trim().toLowerCase();
        const visible = members.filter((item) => item.labId && item.labId.status === 'active')
            .filter((item) => !search || `${item.labId.name} ${item.labId.description} ${item.labId.purpose}`.toLowerCase().includes(search))
            .slice(0, 100);
        const unreadRows = visible.length ? await CboLabMember.aggregate([
            { $match: { _id: { $in: visible.map((item) => item._id) } } },
            { $lookup: {
                from: CboLabActivity.collection.name,
                let: { labId: '$labId', lastReadAt: { $ifNull: ['$lastReadAt', new Date(0)] }, principalKey: '$principalKey' },
                pipeline: [
                    { $match: { $expr: { $and: [
                        { $eq: ['$labId', '$$labId'] },
                        { $gt: ['$createdAt', '$$lastReadAt'] },
                        { $or: [
                            { $eq: [{ $ifNull: ['$actorKey', null] }, null] },
                            { $ne: ['$actorKey', '$$principalKey'] },
                        ] },
                    ] } } },
                    { $count: 'count' },
                ],
                as: 'unread',
            } },
            { $project: { unreadCount: { $ifNull: [{ $arrayElemAt: ['$unread.count', 0] }, 0] } } },
        ]) : [];
        const unreadMap = new Map(unreadRows.map((item) => [String(item._id), item.unreadCount]));
        const labs = await Promise.all(visible.map(async (item) => ({
            ...(await withOwner(item.labId)),
            membership: { id: String(item._id), role: item.role, lastReadAt: item.lastReadAt },
            unreadCount: unreadMap.get(String(item._id)) || 0,
        })));
        res.json({ labs });
    } catch (error) {
        next(error);
    }
};

const getAdminLabs = async (req, res, next) => {
    try {
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
        const search = String(req.query.search || '').trim();
        const filter = {};
        if (req.query.status === 'archived') filter.status = 'archived';
        else if (req.query.status !== 'all') filter.status = 'active';
        if (search) {
            const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.$or = [
                { name: new RegExp(safe, 'i') },
                { description: new RegExp(safe, 'i') },
                { purpose: new RegExp(safe, 'i') },
            ];
        }
        const [records, total] = await Promise.all([
            CboLab.find(filter).sort({ lastActivityAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
                .populate('ownerUser', 'firstName lastName email photo').lean(),
            CboLab.countDocuments(filter),
        ]);
        const ids = records.map((item) => item._id);
        const counts = ids.length ? await CboLabMember.aggregate([
            { $match: { labId: { $in: ids } } },
            { $group: { _id: '$labId', count: { $sum: 1 } } },
        ]) : [];
        const countMap = new Map(counts.map((item) => [String(item._id), item.count]));
        const principal = makePrincipal(req);
        const myMemberships = ids.length ? await CboLabMember.find({ labId: { $in: ids }, principalKey: principal.key }).select('labId role').lean() : [];
        const membershipMap = new Map(myMemberships.map((item) => [String(item.labId), item.role]));
        res.json({
            labs: records.map((lab) => ({
                id: String(lab._id), name: lab.name, description: lab.description || '', purpose: lab.purpose,
                deadline: lab.deadline || null, expiresAt: lab.expiresAt || null, status: lab.status, ownerKey: lab.ownerKey,
                owner: principalLabel(lab.ownerUser), lastActivityAt: lab.lastActivityAt || lab.updatedAt,
                createdAt: lab.createdAt, memberCount: countMap.get(String(lab._id)) || 0,
                myMembership: membershipMap.get(String(lab._id)) || null,
            })),
            page, limit, total, pages: Math.ceil(total / limit),
        });
    } catch (error) {
        next(error);
    }
};

const createLab = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        if (principal.type !== 'user' || principal.role !== 'teacher') return fail(res, 403, 'Only teachers can create Labs.');
        const name = String(req.body.name || '').trim();
        const description = String(req.body.description || '').trim();
        const purpose = PURPOSES.includes(req.body.purpose) ? req.body.purpose : 'General Collaboration';
        if (!name || name.length > 100) return fail(res, 400, 'Lab name is required and must be 100 characters or fewer.');
        if (description.length > 2000) return fail(res, 400, 'Description must be 2,000 characters or fewer.');
        let deadline = null;
        if (req.body.deadline) {
            deadline = new Date(req.body.deadline);
            if (Number.isNaN(deadline.getTime())) return fail(res, 400, 'Enter a valid deadline.');
        }
        const joinCode = makeJoinCode();
        const expiresAt = new Date();
        expiresAt.setFullYear(expiresAt.getFullYear() + 4);
        const lab = await CboLab.create({
            name, description, purpose, deadline, expiresAt, ownerUser: principal.id, ownerKey: principal.key,
            joinCodeHash: codeHash(joinCode),
            joinCodeCiphertext: encryptInviteCode(joinCode),
            joinCodeExpiresAt: new Date(Date.now() + CODE_TTL_DAYS * 24 * 60 * 60 * 1000),
        });
        await CboLabMember.create({ labId: lab._id, principalType: principal.type, principalId: principal.id, principalKey: principal.key, role: 'owner' });
        emitLabEvent(lab._id, { type: 'lab_created', labId: String(lab._id) });
        res.status(201).json({ lab: await withOwner(lab.toObject()), inviteCode: joinCode, inviteCodeExpiresAt: lab.joinCodeExpiresAt });
    } catch (error) {
        next(error);
    }
};

const joinLab = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const now = Date.now();
        const key = `${req.ip || 'unknown'}:${principal.key}`;
        const attempts = JOIN_ATTEMPTS.get(key);
        if (attempts && attempts.resetAt > now && attempts.count >= MAX_JOIN_ATTEMPTS) {
            return fail(res, 429, 'Too many join-code attempts. Try again in 15 minutes.');
        }
        const code = String(req.body.code || '').trim().toUpperCase();
        if (!/^[A-Z0-9_-]{6,32}$/.test(code)) {
            const current = attempts && attempts.resetAt > now ? attempts : { count: 0, resetAt: now + JOIN_WINDOW_MS };
            current.count += 1;
            JOIN_ATTEMPTS.set(key, current);
            return fail(res, 400, 'Enter a valid Lab joining code.');
        }
        const lab = await CboLab.findOne({
            joinCodeHash: codeHash(code), status: 'active', joinCodeRevokedAt: null,
            joinCodeExpiresAt: { $gt: new Date() },
        }).select('+joinCodeHash');
        if (!lab) {
            const current = attempts && attempts.resetAt > now ? attempts : { count: 0, resetAt: now + JOIN_WINDOW_MS };
            current.count += 1;
            JOIN_ATTEMPTS.set(key, current);
            return fail(res, 400, 'That code is invalid, expired, or no longer active.');
        }
        const existing = await CboLabMember.findOne({ labId: lab._id, principalKey: principal.key });
        if (existing) return res.json({ message: 'You are already a member of this Lab.', alreadyMember: true, lab: await withOwner(lab.toObject()) });
        try {
            await CboLabMember.create({ labId: lab._id, principalType: principal.type, principalId: principal.id, principalKey: principal.key, role: 'member' });
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
        JOIN_ATTEMPTS.delete(key);
        await touchLab(lab._id, { type: 'member_joined', principalKey: principal.key });
        res.status(201).json({ message: 'You joined the Lab.', lab: await withOwner(lab.toObject()) });
    } catch (error) {
        next(error);
    }
};

const rotateInviteCode = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (principal.type !== 'user' || access.lab.ownerKey !== principal.key || access.member?.role !== 'owner') {
            return fail(res, 403, 'Only the person who created this Lab can generate a new joining code.');
        }
        if (access.lab.status !== 'active') return fail(res, 409, 'Archived Labs cannot accept new members.');
        const inviteCode = makeJoinCode();
        const expiresAt = new Date(Date.now() + CODE_TTL_DAYS * 24 * 60 * 60 * 1000);
        await CboLab.updateOne({ _id: access.lab._id }, { $set: { joinCodeHash: codeHash(inviteCode), joinCodeCiphertext: encryptInviteCode(inviteCode), joinCodeExpiresAt: expiresAt, joinCodeRevokedAt: null } });
        res.json({ inviteCode, expiresAt });
    } catch (error) {
        next(error);
    }
};

const getCurrentInviteCode = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal);
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (principal.type !== 'user' || !access.member) {
            return fail(res, 403, 'Only a member of this Lab can copy its joining code.');
        }
        if (access.lab.status !== 'active' || access.lab.joinCodeRevokedAt) {
            return fail(res, 409, 'There is no active joining code. Generate a new code first.');
        }
        if (!access.lab.joinCodeExpiresAt || access.lab.joinCodeExpiresAt <= new Date()) {
            return fail(res, 409, 'This joining code has expired. Generate a new code to let people join.');
        }
        const lab = await CboLab.findById(access.lab._id).select('+joinCodeHash +joinCodeCiphertext').lean();
        if (!lab?.joinCodeHash) return fail(res, 409, 'There is no active joining code. Generate a new code first.');
        if (!lab?.joinCodeCiphertext) {
            return fail(res, 409, 'This code was created before copy-later was available. Generate a new code once; you can copy that code again later.');
        }
        res.json({ inviteCode: decryptInviteCode(lab.joinCodeCiphertext), expiresAt: lab.joinCodeExpiresAt });
    } catch (error) {
        next(error);
    }
};

const revokeInviteCode = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (principal.type !== 'user' || access.lab.ownerKey !== principal.key || access.member?.role !== 'owner') {
            return fail(res, 403, 'Only the person who created this Lab can revoke its joining code.');
        }
        await CboLab.updateOne({ _id: access.lab._id }, {
            $set: { joinCodeRevokedAt: new Date() },
            $unset: { joinCodeHash: 1, joinCodeCiphertext: 1, joinCodeExpiresAt: 1 },
        });
        res.json({ message: 'Joining code revoked.' });
    } catch (error) {
        next(error);
    }
};

const archiveLab = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!canManage(access.lab, principal)) return fail(res, 403, 'Only the Lab owner or an administrator can archive this Lab.');
        const status = req.body.status === 'active' ? 'active' : 'archived';
        const update = { $set: { status } };
        if (status === 'archived') {
            update.$set.joinCodeRevokedAt = new Date();
            update.$unset = { joinCodeHash: 1, joinCodeCiphertext: 1, joinCodeExpiresAt: 1 };
        }
        await CboLab.updateOne({ _id: access.lab._id }, update);
        await touchLab(access.lab._id, { type: 'lab_status', status, actorKey: principal.key });
        res.json({ message: status === 'archived' ? 'Lab archived.' : 'Lab restored.', status });
    } catch (error) {
        next(error);
    }
};

const getLabDetails = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const [lab, members, tasks, files, announcements, recentActivity] = await Promise.all([
            withOwner(access.lab),
            CboLabMember.find({ labId: access.lab._id }).sort({ createdAt: 1 }).limit(500).lean(),
            CboLabTask.find({ labId: access.lab._id }).sort({ dueAt: 1, createdAt: -1 }).limit(100).lean(),
            CboLabFile.find({ labId: access.lab._id }).sort({ createdAt: -1 }).limit(100).lean(),
            CboLabAnnouncement.find({ labId: access.lab._id }).sort({ createdAt: -1 }).limit(30).lean(),
            CboLabActivity.find({ labId: access.lab._id }).sort({ createdAt: -1 }).limit(30).lean(),
        ]);
        const memberViews = await serializeMembers(members);
        const assigneeMap = new Map(memberViews.map((item) => [item.id, item]));
        const tasksWithAssignees = tasks.map((item) => ({
            id: String(item._id), title: item.title, description: item.description,
            status: item.status, dueAt: item.dueAt, createdAt: item.createdAt,
            sourceMessageId: item.sourceMessageId ? String(item.sourceMessageId) : null,
            assignedTo: item.assignedToMember ? assigneeMap.get(String(item.assignedToMember)) || null : null,
        }));
        const announcementAuthors = await loadPrincipalLabels(announcements.map((item) => ({ principalType: item.authorType, principalId: item.authorId })));
        const activityAuthors = await loadPrincipalLabels(recentActivity.filter((item) => item.actorKey).map((item) => {
            const separator = item.actorKey.indexOf(':');
            return { principalType: item.actorKey.slice(0, separator), principalId: item.actorKey.slice(separator + 1) };
        }));
        res.json({
            lab,
            membership: access.member ? { id: String(access.member._id), role: access.member.role, lastReadAt: access.member.lastReadAt } : null,
            canManage: canManage(access.lab, principal),
            members: memberViews,
            tasks: tasksWithAssignees,
            files: files.map((item) => ({ id: String(item._id), fileName: item.fileName, mimeType: item.mimeType, size: item.size, uploadedByKey: item.uploadedByKey, createdAt: item.createdAt })),
            announcements: announcements.map((item) => ({ id: String(item._id), title: item.title, body: item.body, createdAt: item.createdAt, author: announcementAuthors.get(`${item.authorType}:${String(item.authorId)}`) || { name: 'Unavailable account' } })),
            recentActivity: recentActivity.map((item) => ({ id: String(item._id), type: item.type, summary: item.summary, createdAt: item.createdAt, actor: item.actorKey ? activityAuthors.get(item.actorKey) || { name: 'Unavailable account' } : { name: 'Lab activity' } })),
        });
    } catch (error) {
        next(error);
    }
};

const updateLabProfile = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!canManage(access.lab, principal)) return fail(res, 403, 'Only the Lab owner or an administrator can edit Lab details.');
        const updates = {};
        if (req.body.name !== undefined) {
            updates.name = String(req.body.name).trim();
            if (!updates.name || updates.name.length > 100) return fail(res, 400, 'Lab name is required and must be 100 characters or fewer.');
        }
        if (req.body.description !== undefined) {
            updates.description = String(req.body.description).trim();
            if (updates.description.length > 2000) return fail(res, 400, 'Description must be 2,000 characters or fewer.');
        }
        if (req.body.purpose !== undefined) {
            if (!PURPOSES.includes(req.body.purpose)) return fail(res, 400, 'Choose a valid Lab purpose.');
            updates.purpose = req.body.purpose;
        }
        if (req.body.deadline !== undefined) {
            if (!req.body.deadline) updates.deadline = null;
            else {
                updates.deadline = new Date(req.body.deadline);
                if (Number.isNaN(updates.deadline.getTime())) return fail(res, 400, 'Enter a valid Lab deadline.');
            }
        }
        if (!Object.keys(updates).length) return fail(res, 400, 'No Lab details were provided.');
        await CboLab.updateOne({ _id: access.lab._id }, { $set: updates });
        await touchLab(access.lab._id, { type: 'lab_updated', actorKey: principal.key });
        res.json({ lab: await withOwner({ ...access.lab, ...updates }) });
    } catch (error) {
        next(error);
    }
};

const getActivity = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
        const filter = { labId: access.lab._id };
        if (req.query.before) {
            const before = new Date(req.query.before);
            if (Number.isNaN(before.getTime())) return fail(res, 400, 'Invalid activity cursor.');
            filter.createdAt = { $lt: before };
        } else if (req.query.unread === '1' && access.member) {
            filter.createdAt = { $gt: access.member.lastReadAt || new Date(0) };
            filter.actorKey = { $ne: principal.key };
        }
        const rows = await CboLabActivity.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean();
        const hasMore = rows.length > limit;
        const page = rows.slice(0, limit);
        const labels = await loadPrincipalLabels(page.filter((item) => item.actorKey).map((item) => {
            const separator = item.actorKey.indexOf(':');
            return { principalType: item.actorKey.slice(0, separator), principalId: item.actorKey.slice(separator + 1) };
        }));
        res.json({
            activities: page.map((item) => ({ id: String(item._id), type: item.type, summary: item.summary, createdAt: item.createdAt, actor: item.actorKey ? labels.get(item.actorKey) || { name: 'Unavailable account' } : { name: 'Lab activity' } })),
            hasMore,
            nextCursor: hasMore && page.length ? page[page.length - 1].createdAt : null,
        });
    } catch (error) {
        next(error);
    }
};

const searchLab = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const query = String(req.query.q || '').trim().slice(0, 80);
        if (query.length < 2) return fail(res, 400, 'Enter at least two characters to search this Lab.');
        const safe = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const pattern = new RegExp(safe, 'i');
        const [messages, tasks, files, announcements] = await Promise.all([
            CboLabMessage.find({ labId: access.lab._id, content: pattern, deletedAt: null }).sort({ createdAt: -1 }).limit(10).lean(),
            CboLabTask.find({ labId: access.lab._id, $or: [{ title: pattern }, { description: pattern }] }).sort({ createdAt: -1 }).limit(10).lean(),
            CboLabFile.find({ labId: access.lab._id, fileName: pattern }).sort({ createdAt: -1 }).limit(10).lean(),
            CboLabAnnouncement.find({ labId: access.lab._id, $or: [{ title: pattern }, { body: pattern }] }).sort({ createdAt: -1 }).limit(10).lean(),
        ]);
        const [messageViews, authors] = await Promise.all([
            serializeMessages(messages),
            loadPrincipalLabels(announcements.map((item) => ({ principalType: item.authorType, principalId: item.authorId }))),
        ]);
        const results = [
            ...messageViews.map((item) => ({ type: 'message', id: item.id, title: item.author.name, snippet: item.content, createdAt: item.createdAt })),
            ...tasks.map((item) => ({ type: 'task', id: String(item._id), title: item.title, snippet: item.description, createdAt: item.createdAt })),
            ...files.map((item) => ({ type: 'file', id: String(item._id), title: item.fileName, snippet: item.mimeType, createdAt: item.createdAt })),
            ...announcements.map((item) => ({ type: 'announcement', id: String(item._id), title: item.title, snippet: item.body, author: authors.get(`${item.authorType}:${String(item.authorId)}`)?.name || 'Lab member', createdAt: item.createdAt })),
        ].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt)).slice(0, 30);
        res.json({ results });
    } catch (error) {
        next(error);
    }
};

const getMessages = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 40));
        const filter = { labId: access.lab._id };
        if (req.query.before) {
            const before = new Date(req.query.before);
            if (Number.isNaN(before.getTime())) return fail(res, 400, 'Invalid message cursor.');
            filter.createdAt = { $lt: before };
        }
        const rows = await CboLabMessage.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean();
        const hasMore = rows.length > limit;
        const page = rows.slice(0, limit).reverse();
        res.json({ messages: await serializeMessages(page), hasMore, nextCursor: hasMore && page.length ? page[0].createdAt : null });
    } catch (error) {
        next(error);
    }
};

const getMessageThread = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!isValidId(req.params.messageId)) return fail(res, 400, 'Invalid message ID.');
        const selected = await CboLabMessage.findOne({ _id: req.params.messageId, labId: access.lab._id }).lean();
        if (!selected) return fail(res, 404, 'Message not found.');
        const root = await getThreadRoot(selected, access.lab._id);
        if (!root) return fail(res, 404, 'The original message in this thread was not found.');
        const replies = await CboLabMessage.find({ labId: access.lab._id, replyTo: root._id })
            .sort({ createdAt: 1, _id: 1 }).limit(100).lean();
        const [parentView, replyViews] = await Promise.all([serializeMessages([root]), serializeMessages(replies)]);
        res.json({ thread: { parent: parentView[0], replies: replyViews, hasMore: replies.length === 100 } });
    } catch (error) {
        next(error);
    }
};

const getMentionNotifications = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const filter = { labId: access.lab._id, recipientKey: principal.key };
        const [rows, unreadCount] = await Promise.all([
            CboLabNotification.find(filter).sort({ createdAt: -1, _id: -1 }).limit(25).lean(),
            CboLabNotification.countDocuments({ ...filter, readAt: null }),
        ]);
        const [messageViews, actorLabels] = await Promise.all([
            serializeMessages(await CboLabMessage.find({ _id: { $in: rows.map((item) => item.messageId) }, labId: access.lab._id }).lean()),
            loadPrincipalLabels(rows.map((item) => {
                const separator = item.actorKey.indexOf(':');
                return { principalType: item.actorKey.slice(0, separator), principalId: item.actorKey.slice(separator + 1) };
            })),
        ]);
        const messageMap = new Map(messageViews.map((item) => [item.id, item]));
        res.json({
            unreadCount,
            notifications: rows.map((item) => ({
                id: String(item._id), messageId: String(item.messageId),
                message: messageMap.get(String(item.messageId)) || null,
                actor: actorLabels.get(item.actorKey) || { name: 'A Lab member' },
                createdAt: item.createdAt, readAt: item.readAt,
            })),
        });
    } catch (error) {
        next(error);
    }
};

const readMentionNotification = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!isValidId(req.params.notificationId)) return fail(res, 400, 'Invalid notification ID.');
        const result = await CboLabNotification.updateOne(
            { _id: req.params.notificationId, labId: access.lab._id, recipientKey: principal.key },
            { $set: { readAt: new Date() } },
        );
        if (!result.matchedCount) return fail(res, 404, 'Notification not found.');
        res.json({ message: 'Notification marked as read.' });
    } catch (error) {
        next(error);
    }
};

const createMessage = async (req, res, next) => {
    const uploadedUrls = [];
    const createdFileIds = [];
    let messageCreated = false;
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (access.lab.status !== 'active') return fail(res, 409, 'This Lab is archived and read-only.');
        const content = String(req.body.content || '').trim();
        const files = Array.isArray(req.files) ? req.files : [];
        if ((!content && !files.length) || content.length > 5000) return fail(res, 400, 'Add a message (up to 5,000 characters) or attach at least one file.');
        let replyTo = null;
        if (req.body.replyTo) {
            if (!isValidId(req.body.replyTo)) return fail(res, 400, 'Invalid reply target.');
            const replyTarget = await CboLabMessage.findOne({ _id: req.body.replyTo, labId: access.lab._id }).select('_id replyTo').lean();
            if (!replyTarget) return fail(res, 404, 'The message you are replying to was not found in this Lab.');
            const root = await getThreadRoot(replyTarget, access.lab._id);
            if (!root) return fail(res, 404, 'The original message in this thread was not found.');
            replyTo = root._id;
        }
        const requestedMentions = Array.isArray(req.body.mentions)
            ? req.body.mentions
            : req.body.mentions ? [req.body.mentions] : [];
        const mentionKeys = [...new Set(requestedMentions.map((key) => String(key).trim()).filter(Boolean))].slice(0, 20);
        const mentionedMembers = mentionKeys.length
            ? await CboLabMember.find({ labId: access.lab._id, principalKey: { $in: mentionKeys } }).select('principalType principalId principalKey').lean()
            : [];
        if (mentionedMembers.length !== mentionKeys.length) return fail(res, 400, 'One or more mentioned people are not members of this Lab.');
        const mentionLabels = await loadPrincipalLabels(mentionedMembers.map((member) => ({ principalType: member.principalType, principalId: member.principalId })));
        if (mentionedMembers.some((member) => {
            const name = mentionLabels.get(member.principalKey)?.name;
            return !name || !content.toLocaleLowerCase().includes(`@${name.toLocaleLowerCase()}`);
        })) return fail(res, 400, 'Each selected mention must appear in the message text.');
        const fileIds = [];
        for (const file of files) {
            const [secureUrl] = await uploadFileList([file], 'cbo-labs');
            uploadedUrls.push(secureUrl);
            const cloudinaryMeta = getCloudinaryMeta(secureUrl);
            if (!cloudinaryMeta) throw new Error('The uploaded file could not be verified.');
            const storedFile = await CboLabFile.create({
                labId: access.lab._id,
                uploadedByType: principal.type,
                uploadedById: principal.id,
                uploadedByKey: principal.key,
                fileName: String(file.originalname || 'attachment').slice(0, 255),
                mimeType: file.mimetype,
                size: file.size,
                secureUrl,
                publicId: cloudinaryMeta.publicId,
                resourceType: cloudinaryMeta.resourceType,
            });
            createdFileIds.push(storedFile._id);
            fileIds.push(storedFile._id);
        }
        const row = await CboLabMessage.create({ labId: access.lab._id, authorType: principal.type, authorId: principal.id, authorKey: principal.key, content, replyTo, mentions: mentionKeys, fileIds });
        messageCreated = true;
        const notifications = mentionedMembers.filter((member) => member.principalKey !== principal.key).map((member) => ({
            labId: access.lab._id,
            recipientType: member.principalType,
            recipientId: member.principalId,
            recipientKey: member.principalKey,
            actorKey: principal.key,
            messageId: row._id,
            kind: 'mention',
        }));
        if (notifications.length) {
            try {
                await CboLabNotification.insertMany(notifications);
            } catch (notificationError) {
                console.error('CBO-Lab mention notification write failed:', notificationError.message);
            }
        }
        const [serialized] = await serializeMessages([row.toObject()]);
        await touchLab(access.lab._id, { type: 'message', message: serialized, actorKey: principal.key });
        if (notifications.length) emitLabEvent(access.lab._id, { type: 'mention_notification' });
        if (replyTo) {
            const parent = await CboLabMessage.findOne({ _id: replyTo, labId: access.lab._id }).lean();
            if (parent) {
                const [parentView] = await serializeMessages([parent]);
                emitLabEvent(access.lab._id, { type: 'message_updated', message: parentView });
            }
        }
        res.status(201).json({ message: serialized });
    } catch (error) {
        if (!messageCreated && createdFileIds.length) await CboLabFile.deleteMany({ _id: { $in: createdFileIds } }).catch(() => {});
        if (!messageCreated && uploadedUrls.length) {
            try {
                await deleteFromCloudinaryManyStrict(uploadedUrls);
            } catch (cleanupError) {
                console.error('CBO-Lab message attachment rollback failed:', cleanupError.message);
            }
        }
        next(error);
    }
};

const updateMessage = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!isValidId(req.params.messageId)) return fail(res, 400, 'Invalid message ID.');
        const message = await CboLabMessage.findOne({ _id: req.params.messageId, labId: access.lab._id });
        if (!message) return fail(res, 404, 'Message not found.');
        if (message.authorKey !== principal.key && !canManage(access.lab, principal)) return fail(res, 403, 'You can only edit your own messages.');
        const content = String(req.body.content || '').trim();
        if (!content || content.length > 5000) return fail(res, 400, 'Message must contain 1–5,000 characters.');
        message.content = content;
        message.editedAt = new Date();
        await message.save();
        const [serialized] = await serializeMessages([message.toObject()]);
        await touchLab(access.lab._id, { type: 'message_updated', message: serialized, actorKey: principal.key });
        res.json({ message: serialized });
    } catch (error) {
        next(error);
    }
};

const deleteMessage = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const message = await CboLabMessage.findOne({ _id: req.params.messageId, labId: access.lab._id });
        if (!message) return fail(res, 404, 'Message not found.');
        if (message.authorKey !== principal.key && !canManage(access.lab, principal)) return fail(res, 403, 'You can only remove your own messages.');
        message.content = '';
        message.deletedAt = new Date();
        await message.save();
        await touchLab(access.lab._id, { type: 'message_removed', messageId: String(message._id), actorKey: principal.key });
        res.json({ message: 'Message removed.' });
    } catch (error) {
        next(error);
    }
};

const toggleReaction = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const emoji = String(req.body.emoji || '');
        if (!REACTIONS.includes(emoji)) return fail(res, 400, 'That reaction is not supported.');
        const message = await CboLabMessage.findOne({ _id: req.params.messageId, labId: access.lab._id });
        if (!message || message.deletedAt) return fail(res, 404, 'Message not found.');
        const existing = message.reactions.find((item) => item.principalKey === principal.key);
        if (existing?.emoji === emoji) message.reactions = message.reactions.filter((item) => item.principalKey !== principal.key);
        else {
            message.reactions = message.reactions.filter((item) => item.principalKey !== principal.key);
            message.reactions.push({ principalKey: principal.key, emoji });
        }
        await message.save();
        const [serialized] = await serializeMessages([message.toObject()]);
        emitLabEvent(access.lab._id, { type: 'reaction', message: serialized });
        res.json({ message: serialized });
    } catch (error) {
        next(error);
    }
};

const toggleMessagePin = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (access.lab.status !== 'active') return fail(res, 409, 'Archived Labs are read-only.');
        if (!isValidId(req.params.messageId)) return fail(res, 400, 'Invalid message ID.');
        const message = await CboLabMessage.findOne({ _id: req.params.messageId, labId: access.lab._id });
        if (!message || message.deletedAt) return fail(res, 404, 'Message not found.');
        message.isPinned = !message.isPinned;
        message.pinnedAt = message.isPinned ? new Date() : null;
        message.pinnedByKey = message.isPinned ? principal.key : null;
        await message.save();
        const [serialized] = await serializeMessages([message.toObject()]);
        await touchLab(access.lab._id, { type: message.isPinned ? 'message_pinned' : 'message_unpinned', message: serialized, actorKey: principal.key });
        res.json({ message: serialized });
    } catch (error) {
        next(error);
    }
};

const streamEvents = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        res.status(200);
        res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.flushHeaders?.();
        res.write(`event: ready\ndata: ${JSON.stringify({ labId: String(access.lab._id) })}\n\n`);
        const eventName = `lab:${String(access.lab._id)}`;
        const send = (payload) => {
            if (!res.writableEnded) res.write(`event: activity\ndata: ${JSON.stringify(payload)}\n\n`);
        };
        const heartbeat = setInterval(() => {
            if (!res.writableEnded) res.write(': keep-alive\n\n');
        }, 25000);
        cboLabEvents.on(eventName, send);
        req.on('close', () => {
            clearInterval(heartbeat);
            cboLabEvents.off(eventName, send);
        });
    } catch (error) {
        next(error);
    }
};

const markRead = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        await CboLabMember.updateOne({ _id: access.member._id }, { $set: { lastReadAt: new Date() } });
        res.json({ message: 'Lab marked as read.' });
    } catch (error) {
        next(error);
    }
};

const addTask = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!canManage(access.lab, principal)) return fail(res, 403, 'Only the Lab owner or an administrator can create tasks.');
        const title = String(req.body.title || '').trim();
        const description = String(req.body.description || '').trim();
        if (!title || title.length > 160) return fail(res, 400, 'Task title is required and must be 160 characters or fewer.');
        if (description.length > 3000) return fail(res, 400, 'Task description must be 3,000 characters or fewer.');
        let dueAt = null;
        if (req.body.dueAt) {
            dueAt = new Date(req.body.dueAt);
            if (Number.isNaN(dueAt.getTime())) return fail(res, 400, 'Enter a valid task deadline.');
        }
        let assignedToMember = null;
        if (req.body.memberId) {
            assignedToMember = await CboLabMember.findOne({ _id: req.body.memberId, labId: access.lab._id }).select('_id').lean();
            if (!assignedToMember) return fail(res, 400, 'Choose a member of this Lab.');
            assignedToMember = assignedToMember._id;
        }
        const task = await CboLabTask.create({ labId: access.lab._id, title, description, dueAt, assignedToMember, createdByKey: principal.key });
        const result = { id: String(task._id), title: task.title, description: task.description, dueAt: task.dueAt, status: task.status, createdAt: task.createdAt, assignedTo: assignedToMember ? String(assignedToMember) : null };
        await touchLab(access.lab._id, { type: 'task_created', task: result, actorKey: principal.key });
        res.status(201).json({ task: result });
    } catch (error) {
        next(error);
    }
};

const createTaskFromMessage = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!canManage(access.lab, principal)) return fail(res, 403, 'Only the Lab owner or an administrator can create tasks.');
        if (access.lab.status !== 'active') return fail(res, 409, 'Archived Labs are read-only.');
        if (!isValidId(req.params.messageId)) return fail(res, 400, 'Invalid message ID.');
        const message = await CboLabMessage.findOne({ _id: req.params.messageId, labId: access.lab._id, deletedAt: null }).lean();
        if (!message) return fail(res, 404, 'Message not found.');
        const existing = await CboLabTask.findOne({ labId: access.lab._id, sourceMessageId: message._id }).lean();
        if (existing) return res.json({ task: { id: String(existing._id), title: existing.title, description: existing.description, dueAt: existing.dueAt, status: existing.status, createdAt: existing.createdAt, sourceMessageId: String(message._id) }, alreadyConverted: true });
        const description = String(message.content || '').slice(0, 3000);
        const title = (description.split(/\r?\n/)[0] || 'Follow up on shared message').trim().slice(0, 160) || 'Follow up on shared message';
        const task = await CboLabTask.create({ labId: access.lab._id, title, description, createdByKey: principal.key, sourceMessageId: message._id });
        const result = { id: String(task._id), title: task.title, description: task.description, dueAt: task.dueAt, status: task.status, createdAt: task.createdAt, sourceMessageId: String(message._id) };
        await touchLab(access.lab._id, { type: 'task_created', task: result, actorKey: principal.key });
        res.status(201).json({ task: result });
    } catch (error) {
        next(error);
    }
};

const updateTask = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!TASK_STATES.includes(req.body.status)) return fail(res, 400, 'Choose a valid task status.');
        const task = await CboLabTask.findOne({ _id: req.params.taskId, labId: access.lab._id });
        if (!task) return fail(res, 404, 'Task not found.');
        const assigned = task.assignedToMember && String(task.assignedToMember) === String(access.member._id);
        if (!canManage(access.lab, principal) && !assigned) return fail(res, 403, 'Only the assignee, Lab owner, or administrator can update this task.');
        task.status = req.body.status;
        await task.save();
        await touchLab(access.lab._id, { type: 'task_updated', taskId: String(task._id), status: task.status, actorKey: principal.key });
        res.json({ task: { id: String(task._id), status: task.status } });
    } catch (error) {
        next(error);
    }
};

const createAnnouncement = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (!canManage(access.lab, principal)) return fail(res, 403, 'Only the Lab owner or an administrator can publish announcements.');
        const title = String(req.body.title || '').trim();
        const body = String(req.body.body || '').trim();
        if (!title || title.length > 160 || !body || body.length > 4000) return fail(res, 400, 'Announcement title and body are required (160 and 4,000 characters max).');
        const item = await CboLabAnnouncement.create({ labId: access.lab._id, authorType: principal.type, authorId: principal.id, authorKey: principal.key, title, body });
        const result = { id: String(item._id), title: item.title, body: item.body, createdAt: item.createdAt, author: { name: principal.name, photo: principal.photo } };
        await touchLab(access.lab._id, { type: 'announcement', announcement: result, actorKey: principal.key });
        res.status(201).json({ announcement: result });
    } catch (error) {
        next(error);
    }
};

const uploadLabFiles = async (req, res, next) => {
    let urls = [];
    const createdIds = [];
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (access.lab.status !== 'active') return fail(res, 409, 'Files cannot be added to an archived Lab.');
        const files = Array.isArray(req.files) ? req.files : [];
        if (!files.length) return fail(res, 400, 'Choose at least one file to upload.');
        for (const file of files) {
            const [url] = await uploadFileList([file], 'cbo-labs');
            urls.push(url);
        }
        const created = [];
        for (const [index, file] of files.entries()) {
            const meta = getCloudinaryMeta(urls[index]);
            if (!meta) throw new Error('The file storage service returned an invalid file URL.');
            const saved = await CboLabFile.create({
                labId: access.lab._id, uploadedByType: principal.type, uploadedById: principal.id,
                uploadedByKey: principal.key, fileName: String(file.originalname || 'File').slice(0, 255),
                mimeType: file.mimetype, size: file.size, secureUrl: urls[index], publicId: meta.publicId, resourceType: meta.resourceType,
            });
            created.push(saved);
            createdIds.push(saved._id);
        }
        const fileViews = created.map((file) => ({ id: String(file._id), fileName: file.fileName, mimeType: file.mimeType, size: file.size, uploadedByKey: file.uploadedByKey, createdAt: file.createdAt }));
        await touchLab(access.lab._id, { type: 'files_added', files: fileViews, actorKey: principal.key });
        res.status(201).json({ files: fileViews });
    } catch (error) {
        if (createdIds.length) await CboLabFile.deleteMany({ _id: { $in: createdIds } });
        if (urls.length) await deleteFromCloudinaryMany(urls);
        next(error);
    }
};

const deleteLabFile = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const file = await CboLabFile.findOne({ _id: req.params.fileId, labId: access.lab._id });
        if (!file) return fail(res, 404, 'File not found.');
        if (file.uploadedByKey !== principal.key && !canManage(access.lab, principal)) return fail(res, 403, 'Only the uploader, Lab owner, or administrator can remove this file.');
        await CboLabFile.deleteOne({ _id: file._id });
        await deleteFromCloudinaryMany([file.secureUrl]);
        await touchLab(access.lab._id, { type: 'file_removed', fileId: String(file._id), actorKey: principal.key });
        res.json({ message: 'File removed.' });
    } catch (error) {
        next(error);
    }
};

const downloadLabFile = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        const file = await CboLabFile.findOne({ _id: req.params.fileId, labId: access.lab._id }).lean();
        if (!file) return fail(res, 404, 'File not found.');
        const source = new URL(file.secureUrl);
        if (source.protocol !== 'https:' || source.hostname !== 'res.cloudinary.com') return fail(res, 502, 'The stored file location is not trusted.');
        let remote;
        try {
            remote = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(15000) });
        } catch {
            return fail(res, 502, 'The shared file is temporarily unavailable.');
        }
        if (!remote.ok) return fail(res, 502, 'The shared file is temporarily unavailable.');
        const declaredLength = Number(remote.headers.get('content-length'));
        if (Number.isFinite(declaredLength) && declaredLength > 10 * 1024 * 1024) return fail(res, 502, 'The stored file exceeds the allowed size.');
        let bytes;
        try {
            bytes = Buffer.from(await remote.arrayBuffer());
        } catch {
            return fail(res, 502, 'The shared file could not be downloaded.');
        }
        if (bytes.length > 10 * 1024 * 1024) return fail(res, 502, 'The stored file exceeds the allowed size.');
        const safeName = file.fileName.replace(/[\r\n"]/g, '_');
        res.set({
            'Content-Type': file.mimeType,
            'Content-Length': String(bytes.length),
            'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
        });
        res.send(bytes);
    } catch (error) {
        next(error);
    }
};

const removeMember = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { allowAdminOversight: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (principal.type !== 'user' || access.lab.ownerKey !== principal.key || access.member?.role !== 'owner') {
            return fail(res, 403, 'Only the person who created this Lab can remove members.');
        }
        const member = await CboLabMember.findOne({ _id: req.params.memberId, labId: access.lab._id });
        if (!member) return fail(res, 404, 'Member not found.');
        if (member.role === 'owner') return fail(res, 409, 'The Lab owner cannot be removed. Archive the Lab instead.');
        await CboLabMember.deleteOne({ _id: member._id });
        await touchLab(access.lab._id, { type: 'member_removed', actorKey: principal.key, removedPrincipalKey: member.principalKey });
        res.json({ message: 'Member removed.' });
    } catch (error) {
        next(error);
    }
};

const leaveLab = async (req, res, next) => {
    try {
        const principal = makePrincipal(req);
        const access = await getAccess(req.params.labId, principal, { requireMember: true });
        if (access.error) return fail(res, access.error.status, access.error.message);
        if (access.member.role === 'owner') return fail(res, 409, 'The Lab owner cannot leave. Archive the Lab or assign ownership first.');
        await CboLabMember.deleteOne({ _id: access.member._id });
        await touchLab(access.lab._id, { type: 'member_left', principalKey: principal.key });
        res.json({ message: 'You left the Lab.' });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getMyLabs, getAdminLabs, createLab, joinLab, getLabDetails, updateLabProfile, getActivity, searchLab, getMessages,
    getMessageThread, getMentionNotifications, readMentionNotification,
    createMessage, updateMessage, deleteMessage, toggleReaction, toggleMessagePin, streamEvents,
    markRead, addTask, createTaskFromMessage, updateTask, createAnnouncement, uploadLabFiles, deleteLabFile, downloadLabFile,
    rotateInviteCode, getCurrentInviteCode, revokeInviteCode, archiveLab, removeMember, leaveLab,
};
