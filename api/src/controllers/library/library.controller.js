const mongoose = require('mongoose');
const LibraryBook = require('../../models/libraryBook.model.js');
const LibraryBookCopy = require('../../models/libraryBookCopy.model.js');
const LibraryBorrowing = require('../../models/libraryBorrowing.model.js');
const LibraryNotification = require('../../models/libraryNotification.model.js');
const LibraryAuditLog = require('../../models/libraryAuditLog.model.js');
const StudentModel = require('../../models/student.model.js');
const ClassModel = require('../../models/class.model.js');
const { UserModel } = require('../../models/user.model.js');

const fail = (res, status, message) => res.status(status).json({ message });
const cleanText = (value, max = 240) => String(value || '').trim().slice(0, max);
const pageArgs = (query) => ({ page: Math.max(1, Number.parseInt(query.page, 10) || 1), limit: Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20)) });
const safeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const populateLoan = [{ path: 'student', select: 'admissionNumber class', populate: [{ path: 'user', select: 'firstName lastName email photo' }, { path: 'class', select: 'className classCode' }] }, { path: 'copy', select: 'copyCode status' }, { path: 'book', select: 'title authors subject edition publisher' }, { path: 'issuedBy', select: 'firstName lastName' }, { path: 'returnedBy', select: 'firstName lastName' }];

exports.getCatalog = async (req, res, next) => {
    try {
        const { page, limit } = pageArgs(req.query);
        const q = cleanText(req.query.q, 120);
        const filter = { isArchived: false };
        if (q) filter.$or = [{ title: { $regex: safeRegex(q), $options: 'i' } }, { authors: { $regex: safeRegex(q), $options: 'i' } }, { subject: { $regex: safeRegex(q), $options: 'i' } }, { publisher: { $regex: safeRegex(q), $options: 'i' } }];
        if (req.query.subject) filter.subject = cleanText(req.query.subject, 100);
        if (req.query.classId && mongoose.isValidObjectId(req.query.classId)) filter.classes = req.query.classId;
        const [books, total] = await Promise.all([LibraryBook.find(filter).sort({ title: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(), LibraryBook.countDocuments(filter)]);
        const ids = books.map((b) => b._id);
        const copyCounts = ids.length ? await LibraryBookCopy.aggregate([{ $match: { book: { $in: ids } } }, { $group: { _id: { book: '$book', status: '$status' }, count: { $sum: 1 } } }]) : [];
        const counts = new Map(); for (const item of copyCounts) counts.set(`${item._id.book}:${item._id.status}`, item.count);
        res.json({ books: books.map((b) => ({ ...b, id: String(b._id), copies: { available: counts.get(`${b._id}:available`) || 0, borrowed: counts.get(`${b._id}:borrowed`) || 0, lost: counts.get(`${b._id}:lost`) || 0, damaged: counts.get(`${b._id}:damaged`) || 0 } })), page, limit, total, totalPages: Math.ceil(total / limit) });
    } catch (error) { next(error); }
};

exports.getClasses = async (req, res, next) => {
    try {
        const { page, limit } = pageArgs(req.query);
        const [classes, total] = await Promise.all([
            ClassModel.find({ isActive: true }).select('className classCode grade academicYear').sort({ className: 1 }).skip((page - 1) * limit).limit(limit).lean(),
            ClassModel.countDocuments({ isActive: true }),
        ]);
        res.json({ classes, page, limit, total, totalPages: Math.ceil(total / limit) });
    } catch (error) { next(error); }
};

exports.getInventory = async (req, res, next) => {
    try {
        const { page, limit } = pageArgs(req.query); const q = cleanText(req.query.q, 120);
        const filter = { isArchived: false };
        if (q) { const matchedCopies = await LibraryBookCopy.find({ copyCode: { $regex: safeRegex(q), $options: 'i' } }).select('book').limit(500).lean(); filter.$or = [{ title: { $regex: safeRegex(q), $options: 'i' } }, { authors: { $regex: safeRegex(q), $options: 'i' } }, { _id: { $in: matchedCopies.map((c) => c.book) } }]; }
        if (req.query.subject) filter.subject = cleanText(req.query.subject, 100);
        const [books, total] = await Promise.all([LibraryBook.find(filter).sort({ title: 1 }).skip((page - 1) * limit).limit(limit).lean(), LibraryBook.countDocuments(filter)]);
        const copies = books.length ? await LibraryBookCopy.find({ book: { $in: books.map((b) => b._id) }, ...(req.query.status ? { status: req.query.status } : {}) }).sort({ copyCode: 1 }).limit(500).lean() : [];
        res.json({ books: books.map((b) => ({ ...b, id: String(b._id), copies: copies.filter((c) => String(c.book) === String(b._id)).map((c) => ({ ...c, id: String(c._id) })) })), page, limit, total, totalPages: Math.ceil(total / limit) });
    } catch (error) { next(error); }
};

exports.createBook = async (req, res, next) => {
    try {
        const title = cleanText(req.body.title); if (!title) return fail(res, 400, 'Book title is required.');
        const classes = Array.isArray(req.body.classes) ? req.body.classes.filter(mongoose.isValidObjectId) : [];
        if (classes.length && await ClassModel.countDocuments({ _id: { $in: classes } }) !== classes.length) return fail(res, 400, 'One or more selected classes were not found.');
        const book = await LibraryBook.create({ title, normalizedTitle: title.toLowerCase(), authors: (Array.isArray(req.body.authors) ? req.body.authors : String(req.body.authors || '').split(',')).map((x) => cleanText(x, 120)).filter(Boolean).slice(0, 20), publisher: cleanText(req.body.publisher, 160), subject: cleanText(req.body.subject, 100), classes, edition: cleanText(req.body.edition, 80), isbn: cleanText(req.body.isbn, 32), description: cleanText(req.body.description, 2000), createdBy: req.user._id });
        await LibraryAuditLog.create({ actor: req.user._id, action: 'book_created', targetType: 'book', targetId: book._id, details: { title: book.title } });
        res.status(201).json({ book });
    } catch (error) { next(error); }
};

exports.updateBook = async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 400, 'Invalid book id.');
        const book = await LibraryBook.findById(req.params.id); if (!book || book.isArchived) return fail(res, 404, 'Book not found.');
        const allowed = ['title', 'publisher', 'subject', 'edition', 'isbn', 'description', 'coverImage']; const changes = {};
        for (const key of allowed) if (req.body[key] !== undefined) { changes[key] = cleanText(req.body[key], key === 'description' ? 2000 : 800); book[key] = changes[key]; }
        if (req.body.authors !== undefined) { changes.authors = (Array.isArray(req.body.authors) ? req.body.authors : String(req.body.authors).split(',')).map((x) => cleanText(x, 120)).filter(Boolean).slice(0, 20); book.authors = changes.authors; }
        if (req.body.classes !== undefined) {
            if (!Array.isArray(req.body.classes)) return fail(res, 400, 'Classes must be supplied as a list.');
            changes.classes = req.body.classes.filter(mongoose.isValidObjectId);
            if (changes.classes.length !== req.body.classes.length || (changes.classes.length && await ClassModel.countDocuments({ _id: { $in: changes.classes } }) !== changes.classes.length)) return fail(res, 400, 'One or more selected classes were not found.');
            book.classes = changes.classes;
        }
        if (changes.title) book.normalizedTitle = changes.title.toLowerCase();
        await book.save(); await LibraryAuditLog.create({ actor: req.user._id, action: 'book_updated', targetType: 'book', targetId: book._id, details: { updated: changes } });
        res.json({ book });
    } catch (error) { next(error); }
};

exports.addCopies = async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 400, 'Invalid book id.');
        const book = await LibraryBook.findOne({ _id: req.params.id, isArchived: false }); if (!book) return fail(res, 404, 'Book not found.');
        const amount = Number.parseInt(req.body.count, 10); if (!Number.isInteger(amount) || amount < 1 || amount > 500) return fail(res, 400, 'Choose between 1 and 500 copies.');
        const prefix = cleanText(req.body.prefix || `LIB-${book.title.replace(/[^a-z0-9]/gi, '').slice(0, 12)}`, 30).toUpperCase();
        if (!/^[A-Z0-9-]+$/.test(prefix)) return fail(res, 400, 'Copy-code prefix can contain only letters, numbers, and hyphens.');
        const start = Math.max(1, Number.parseInt(req.body.startNumber, 10) || 1);
        const docs = Array.from({ length: amount }, (_, i) => ({ book: book._id, copyCode: `${prefix}-${String(start + i).padStart(3, '0')}`, addedBy: req.user._id }));
        const created = await LibraryBookCopy.insertMany(docs, { ordered: true });
        await LibraryAuditLog.create({ actor: req.user._id, action: 'copies_added', targetType: 'book', targetId: book._id, details: { count: created.length, copyCodes: created.map((c) => c.copyCode) } });
        res.status(201).json({ count: created.length, copies: created });
    } catch (error) { if (error.code === 11000) return fail(res, 409, 'A copy code in that range already exists. Choose a different starting number.'); next(error); }
};

exports.updateCopy = async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 400, 'Invalid copy id.');
        const copy = await LibraryBookCopy.findById(req.params.id); if (!copy) return fail(res, 404, 'Copy not found.');
        const allowed = ['available', 'lost', 'damaged']; if (!allowed.includes(req.body.status)) return fail(res, 400, 'Only available, lost, or damaged status can be assigned here.');
        if (copy.status === 'borrowed') return fail(res, 409, 'Return or cancel the active borrowing before changing this copy.');
        copy.status = req.body.status; copy.condition = req.body.status === 'damaged' ? 'damaged' : cleanText(req.body.condition || 'good').toLowerCase(); copy.conditionNotes = cleanText(req.body.notes, 500); await copy.save();
        await LibraryAuditLog.create({ actor: req.user._id, action: 'copy_updated', targetType: 'copy', targetId: copy._id, reason: copy.conditionNotes, details: { status: copy.status, condition: copy.condition } });
        res.json({ copy });
    } catch (error) { next(error); }
};

exports.searchBorrowers = async (req, res, next) => {
    try {
        const q = cleanText(req.query.q, 100); if (q.length < 2) return res.json({ students: [] });
        const matcher = new RegExp(safeRegex(q), 'i');
        const [students, byName] = await Promise.all([StudentModel.find({ admissionNumber: matcher }).select('admissionNumber class user').populate([{ path: 'user', select: 'firstName lastName email isActive isDeleted' }, { path: 'class', select: 'className classCode' }]).limit(15).lean(), UserModel.find({ role: 'student', isDeleted: { $ne: true }, isActive: true, $or: [{ firstName: matcher }, { lastName: matcher }, { email: matcher }] }).select('_id').limit(15).lean()]);
        const ids = [...new Set([...students.map((s) => String(s._id)), ...byName.map((u) => String(u._id))])];
        const users = byName.map((u) => u._id); const more = users.length ? await StudentModel.find({ user: { $in: users } }).select('admissionNumber class user').populate([{ path: 'user', select: 'firstName lastName email isActive isDeleted' }, { path: 'class', select: 'className classCode' }]).limit(15).lean() : [];
        const results = [...students, ...more].filter((s, i, a) => a.findIndex((x) => String(x._id) === String(s._id)) === i && s.user && !s.user.isDeleted && s.user.isActive).slice(0, 20);
        res.json({ students: results.map((s) => ({ id: String(s._id), name: `${s.user.firstName} ${s.user.lastName}`.trim(), email: s.user.email, admissionNumber: s.admissionNumber || '', className: s.class?.className || '', classCode: s.class?.classCode || '' })) });
    } catch (error) { next(error); }
};

exports.getBorrowers = async (req, res, next) => {
    try {
        const { page, limit } = pageArgs(req.query);
        const q = cleanText(req.query.q, 100);
        const matcher = q ? new RegExp(safeRegex(q), 'i') : null;
        const userFilter = { role: 'student', isActive: true, isDeleted: { $ne: true } };
        if (matcher) {
            const admissionProfiles = await StudentModel.find({ admissionNumber: matcher }).select('user').lean();
            userFilter.$or = [{ firstName: matcher }, { lastName: matcher }, { email: matcher }, { _id: { $in: admissionProfiles.map((item) => item.user) } }];
        }
        const users = await UserModel.find(userFilter).select('_id firstName lastName email').sort({ lastName: 1, firstName: 1 }).skip((page - 1) * limit).limit(limit).lean();
        const userIds = users.map((u) => u._id);
        const studentFilter = { user: { $in: userIds } };
        const [students, totalUsers] = await Promise.all([
            StudentModel.find(studentFilter).select('user admissionNumber class').populate({ path: 'class', select: 'className classCode' }).lean(),
            UserModel.countDocuments(userFilter),
        ]);
        const studentIds = students.map((s) => s._id);
        const stats = studentIds.length ? await LibraryBorrowing.aggregate([
            { $match: { student: { $in: studentIds } } },
            { $group: { _id: '$student', total: { $sum: 1 }, active: { $sum: { $cond: [{ $eq: ['$status', 'borrowed'] }, 1, 0] } } } },
        ]) : [];
        const statMap = new Map(stats.map((s) => [String(s._id), s]));
        res.json({ borrowers: students.map((s) => { const user = users.find((u) => String(u._id) === String(s.user)); const stat = statMap.get(String(s._id)) || {}; return { id: String(s._id), name: `${user?.firstName || ''} ${user?.lastName || ''}`.trim(), admissionNumber: s.admissionNumber || '', className: s.class?.className || '', classCode: s.class?.classCode || '', totalLoans: stat.total || 0, activeLoans: stat.active || 0 }; }), page, limit, total: totalUsers, totalPages: Math.ceil(totalUsers / limit) });
    } catch (error) { next(error); }
};

exports.issueBook = async (req, res, next) => {
    const session = await mongoose.startSession(); let result;
    try {
        if (!mongoose.isValidObjectId(req.body.studentId)) return fail(res, 400, 'Select a valid student.');
        const copyCode = cleanText(req.body.copyCode, 64).toUpperCase(); if (!copyCode) return fail(res, 400, 'Enter the physical copy code.');
        const dueAt = new Date(req.body.dueAt); if (Number.isNaN(dueAt.getTime()) || dueAt <= new Date()) return fail(res, 400, 'Choose a future return date.');
        const student = await StudentModel.findById(req.body.studentId).populate([{ path: 'user', select: 'firstName lastName isActive isDeleted' }, { path: 'class', select: 'className classCode' }]).lean();
        if (!student || !student.user || !student.user.isActive || student.user.isDeleted) return fail(res, 404, 'Active student not found.');
        const copy = await LibraryBookCopy.findOne({ copyCode }).populate('book', 'title isArchived').lean(); if (!copy || !copy.book || copy.book.isArchived) return fail(res, 404, 'Book copy not found.');
        if (copy.status !== 'available') return fail(res, 409, 'This physical copy is not available.');
        const commit = async (s) => {
            const updated = await LibraryBookCopy.findOneAndUpdate({ _id: copy._id, status: 'available' }, { $set: { status: 'borrowed' } }, { new: true, session: s });
            if (!updated) throw Object.assign(new Error('This copy was just issued to someone else.'), { statusCode: 409 });
            const issuedAt = new Date();
            const [loan] = await LibraryBorrowing.create([{ student: student._id, copy: copy._id, book: copy.book._id, issuedAt, dueAt, issuedBy: req.user._id, studentNameAtIssue: `${student.user.firstName} ${student.user.lastName}`.trim(), admissionNumberAtIssue: student.admissionNumber || '', classNameAtIssue: student.class?.className || '', bookTitleAtIssue: copy.book.title, copyCodeAtIssue: copy.copyCode }], { session: s });
            await LibraryNotification.create([{ user: student.user._id, borrowing: loan._id, kind: 'issue', title: 'Book issued', message: `${copy.book.title} (${copy.copyCode}) was issued. Please return it by ${dueAt.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi' })}.`, sentAt: issuedAt }], { session: s });
            await LibraryAuditLog.create([{ actor: req.user._id, action: 'issued', targetType: 'borrowing', targetId: loan._id, occurredAt: issuedAt, details: { copy: copy.copyCode, student: String(student._id), dueAt } }], { session: s }); return loan;
        };
        try { await session.withTransaction(async () => { result = await commit(session); }); } catch (error) { if (!/Transaction numbers are only allowed|replica set|does not support transactions/i.test(error.message || '')) throw error; await session.endSession(); const atomicCopy = await LibraryBookCopy.findOneAndUpdate({ _id: copy._id, status: 'available' }, { $set: { status: 'borrowed' } }, { new: true }); if (!atomicCopy) return fail(res, 409, 'This copy was just issued to someone else.'); try { result = await commitLoanFallback({ student, copy, dueAt, actor: req.user._id }); } catch (fallbackError) { await LibraryBookCopy.findOneAndUpdate({ _id: copy._id, status: 'borrowed' }, { $set: { status: 'available' } }); throw fallbackError; } }
        res.status(201).json({ borrowing: result });
    } catch (error) { if (error.statusCode) return fail(res, error.statusCode, error.message); next(error); } finally { await session.endSession().catch(() => {}); }
};

async function commitLoanFallback({ student, copy, dueAt, actor }) {
    const issuedAt = new Date(); const loan = await LibraryBorrowing.create({ student: student._id, copy: copy._id, book: copy.book._id, issuedAt, dueAt, issuedBy: actor, studentNameAtIssue: `${student.user.firstName} ${student.user.lastName}`.trim(), admissionNumberAtIssue: student.admissionNumber || '', classNameAtIssue: student.class?.className || '', bookTitleAtIssue: copy.book.title, copyCodeAtIssue: copy.copyCode });
    await Promise.all([LibraryNotification.create({ user: student.user._id, borrowing: loan._id, kind: 'issue', title: 'Book issued', message: `${copy.book.title} (${copy.copyCode}) has been issued.`, sentAt: issuedAt }), LibraryAuditLog.create({ actor, action: 'issued', targetType: 'borrowing', targetId: loan._id, occurredAt: issuedAt, details: { copy: copy.copyCode, student: String(student._id), dueAt } })]); return loan;
}

exports.getActiveByCopy = async (req, res, next) => {
    try { const code = cleanText(req.params.code, 64).toUpperCase(); const loan = await LibraryBorrowing.findOne({ copyCodeAtIssue: code, status: 'borrowed' }).populate(populateLoan).lean(); if (!loan) return fail(res, 404, 'No active borrowing found for this copy.'); res.json({ borrowing: loan }); } catch (error) { next(error); }
};

exports.returnBook = async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        const code = cleanText(req.body.copyCode, 64).toUpperCase(); if (!code) return fail(res, 400, 'Enter the physical copy code.');
        const condition = cleanText(req.body.condition || 'good').toLowerCase(); if (!['good', 'damaged', 'other'].includes(condition)) return fail(res, 400, 'Choose Good, Damaged, or Other condition.');
        const commit = async (s) => {
            const loan = await LibraryBorrowing.findOne({ copyCodeAtIssue: code, status: 'borrowed' }).session(s); if (!loan) throw Object.assign(new Error('No active borrowing found for this copy.'), { statusCode: 404 });
            const returnedAt = new Date(); loan.status = 'returned'; loan.returnedAt = returnedAt; loan.returnedBy = req.user._id; loan.returnCondition = condition; loan.returnNotes = cleanText(req.body.notes, 1000); await loan.save({ session: s });
            await LibraryBookCopy.findByIdAndUpdate(loan.copy, { $set: { status: condition === 'damaged' ? 'damaged' : 'available', condition, conditionNotes: loan.returnNotes } }, { session: s });
            const student = await StudentModel.findById(loan.student).select('user').session(s).lean();
            if (student?.user) await LibraryNotification.create([{ user: student.user, borrowing: loan._id, kind: 'return', title: 'Book returned', message: `${loan.bookTitleAtIssue} (${code}) was returned.`, sentAt: returnedAt }], { session: s });
            await LibraryAuditLog.create([{ actor: req.user._id, action: 'returned', targetType: 'borrowing', targetId: loan._id, occurredAt: returnedAt, details: { copy: code, condition, notes: loan.returnNotes } }], { session: s }); return loan;
        };
        let loan; try { await session.withTransaction(async () => { loan = await commit(session); }); } catch (error) { if (error.statusCode) return fail(res, error.statusCode, error.message); if (/Transaction numbers are only allowed|replica set|does not support transactions/i.test(error.message || '')) { await session.endSession(); const active = await LibraryBorrowing.findOne({ copyCodeAtIssue: code, status: 'borrowed' }); if (!active) return fail(res, 404, 'No active borrowing found for this copy.'); const returnedAt = new Date(); const updated = await LibraryBorrowing.findOneAndUpdate({ _id: active._id, status: 'borrowed' }, { $set: { status: 'returned', returnedAt, returnedBy: req.user._id, returnCondition: condition, returnNotes: cleanText(req.body.notes, 1000) } }, { new: true }); if (!updated) return fail(res, 409, 'This book return is already being processed.'); await LibraryBookCopy.findByIdAndUpdate(active.copy, { $set: { status: condition === 'damaged' ? 'damaged' : 'available', condition, conditionNotes: updated.returnNotes } }); loan = updated; await LibraryAuditLog.create({ actor: req.user._id, action: 'returned', targetType: 'borrowing', targetId: loan._id, occurredAt: returnedAt, details: { copy: code, condition } }); } else throw error; }
        res.json({ borrowing: loan });
    } catch (error) { next(error); } finally { await session.endSession().catch(() => {}); }
};

exports.getBorrowings = async (req, res, next) => {
    try { const { page, limit } = pageArgs(req.query); const filter = {}; if (['borrowed', 'returned', 'cancelled'].includes(req.query.status)) filter.status = req.query.status; if (req.query.studentId && mongoose.isValidObjectId(req.query.studentId)) filter.student = req.query.studentId; if (req.query.copyCode) filter.copyCodeAtIssue = cleanText(req.query.copyCode, 64).toUpperCase(); if (req.query.status === 'overdue') { filter.status = 'borrowed'; filter.dueAt = { $lt: new Date() }; }
        const q = cleanText(req.query.q, 100); if (q) { const matcher = new RegExp(safeRegex(q), 'i'); filter.$or = [{ copyCodeAtIssue: matcher }, { bookTitleAtIssue: matcher }, { studentNameAtIssue: matcher }, { admissionNumberAtIssue: matcher }]; }
        const [borrowings, total] = await Promise.all([LibraryBorrowing.find(filter).populate(populateLoan).sort({ issuedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), LibraryBorrowing.countDocuments(filter)]); res.json({ borrowings: borrowings.map((b) => ({ ...b, overdue: b.status === 'borrowed' && b.dueAt < new Date() })), page, limit, total, totalPages: Math.ceil(total / limit) });
    } catch (error) { next(error); }
};

exports.getMyBorrowings = async (req, res, next) => {
    try { const student = await StudentModel.findOne({ user: req.user._id }).select('_id').lean(); if (!student) return res.json({ borrowings: [], notifications: [] }); const { page, limit } = pageArgs(req.query); const [borrowings, total, notifications] = await Promise.all([LibraryBorrowing.find({ student: student._id }).populate([{ path: 'book', select: 'title authors subject' }, { path: 'copy', select: 'copyCode status' }, { path: 'issuedBy', select: 'firstName lastName' }, { path: 'returnedBy', select: 'firstName lastName' }]).sort({ issuedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), LibraryBorrowing.countDocuments({ student: student._id }), LibraryNotification.find({ user: req.user._id }).sort({ sentAt: -1 }).limit(20).lean()]); res.json({ borrowings, notifications, page, limit, total, totalPages: Math.ceil(total / limit) }); } catch (error) { next(error); }
};

exports.getDashboard = async (_req, res, next) => {
    try { const [titles, copies, available, borrowed, lost, damaged, overdue, borrowers, recentLoans, recentAdds, reminders] = await Promise.all([LibraryBook.countDocuments({ isArchived: false }), LibraryBookCopy.countDocuments(), LibraryBookCopy.countDocuments({ status: 'available' }), LibraryBookCopy.countDocuments({ status: 'borrowed' }), LibraryBookCopy.countDocuments({ status: 'lost' }), LibraryBookCopy.countDocuments({ status: 'damaged' }), LibraryBorrowing.countDocuments({ status: 'borrowed', dueAt: { $lt: new Date() } }), LibraryBorrowing.aggregate([{ $match: { status: { $in: ['borrowed', 'returned'] } } }, { $group: { _id: '$student' } }, { $count: 'total' }]), LibraryBorrowing.find().sort({ issuedAt: -1 }).limit(10).select('bookTitleAtIssue copyCodeAtIssue studentNameAtIssue issuedAt returnedAt status').lean(), LibraryAuditLog.find({ action: 'copies_added' }).sort({ occurredAt: -1 }).limit(5).lean(), LibraryAuditLog.find({ action: 'reminder_sent' }).sort({ occurredAt: -1 }).limit(5).lean()]); res.json({ stats: { titles, copies, available, borrowed, lost, damaged, overdue, borrowers: borrowers[0]?.total || 0 }, recentLoans, recentAdds, reminders }); } catch (error) { next(error); }
};

exports.sendReminders = async (req, res, next) => {
    try { const cutoff = new Date(); const threshold = new Date(cutoff.getTime() + 3 * 86400000); const loans = await LibraryBorrowing.find({ status: 'borrowed', dueAt: { $lte: threshold } }).sort({ dueAt: 1 }).limit(200).populate('student', 'user').lean(); const now = new Date(); let sent = 0; for (const loan of loans) { const userId = loan.student?.user; if (!userId) continue; const kind = loan.dueAt < now ? 'overdue' : 'reminder'; await LibraryNotification.create({ user: userId, borrowing: loan._id, kind, title: kind === 'overdue' ? 'Library book overdue' : 'Library book due soon', message: `${loan.bookTitleAtIssue} (${loan.copyCodeAtIssue}) ${kind === 'overdue' ? 'is overdue' : 'is due'} ${new Date(loan.dueAt).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi' })}.`, sentAt: now }); await LibraryAuditLog.create({ actor: req.user._id, action: 'reminder_sent', targetType: 'borrowing', targetId: loan._id, occurredAt: now, details: { user: String(userId), kind } }); sent++; } res.json({ sent }); } catch (error) { next(error); }
};

exports.getNotifications = async (req, res, next) => { try { const notifications = await LibraryNotification.find({ user: req.user._id }).sort({ sentAt: -1 }).limit(50).lean(); res.json({ notifications }); } catch (error) { next(error); } };
exports.getAuditLog = async (req, res, next) => { try { const { page, limit } = pageArgs(req.query); const [logs, total] = await Promise.all([LibraryAuditLog.find().populate('actor', 'firstName lastName email').sort({ occurredAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), LibraryAuditLog.countDocuments()]); res.json({ logs, page, limit, total, totalPages: Math.ceil(total / limit) }); } catch (error) { next(error); } };

exports.correctBorrowing = async (req, res, next) => { try { if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 400, 'Invalid transaction.'); const reason = cleanText(req.body.reason, 1000); if (reason.length < 4) return fail(res, 400, 'A correction reason is required.'); const loan = await LibraryBorrowing.findById(req.params.id); if (!loan) return fail(res, 404, 'Transaction not found.'); const changes = {}; if (req.body.dueAt !== undefined) { const d = new Date(req.body.dueAt); if (Number.isNaN(d.getTime())) return fail(res, 400, 'Invalid due date.'); changes.dueAt = { from: loan.dueAt, to: d }; loan.dueAt = d; } if (Object.keys(changes).length === 0) return fail(res, 400, 'No supported correction supplied.'); loan.corrections.push({ actor: req.user._id, at: new Date(), reason, changes }); await loan.save(); await LibraryAuditLog.create({ actor: req.user._id, action: 'transaction_corrected', targetType: 'borrowing', targetId: loan._id, reason, details: changes }); res.json({ borrowing: loan }); } catch (error) { next(error); } };
