const mongoose = require('mongoose');
const Lesson = require('../../models/lesson.model.js');
const Homework = require('../../models/homework.model.js');
const Exam = require('../../models/exam.model.js');
const ExamSitting = require('../../models/examSitting.model.js');

const models = { lesson: Lesson, homework: Homework, exam: Exam, report: ExamSitting };
const owned = { lesson: 'teacher', homework: 'teacher', exam: 'teacher', report: 'createdBy' };
const cleanExpired = async (teacherId) => {
  const cutoff = new Date(Date.now() - 90 * 86400000);
  await Promise.all(Object.entries(models).map(([type, Model]) => Model.deleteMany({ [owned[type]]: teacherId, deletedAt: { $lte: cutoff } })));
};
const listRecycleBin = async (req, res, next) => {
  try {
    await cleanExpired(req.teacher._id);
    const q = String(req.query.search || '').trim();
    const rx = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
    const results = await Promise.all(Object.entries(models).map(async ([type, Model]) => {
      const docs = await Model.find({ [owned[type]]: req.teacher._id, deletedAt: { $ne: null }, ...(rx ? { $or: [{ title: rx }, { subject: rx }] } : {}) }).select('title subject class deletedAt createdAt').populate('class', 'className classCode').sort({ deletedAt: -1 }).lean();
      return docs.map((doc) => ({ ...doc, type, label: type === 'report' ? 'Report book group' : type[0].toUpperCase() + type.slice(1) }));
    }));
    res.json({ items: results.flat().sort((a,b) => new Date(b.deletedAt)-new Date(a.deletedAt)) });
  } catch (e) { next(e); }
};
const setDeleted = async (req, res, next) => {
  try {
    const { type, id } = req.params;
    if (!models[type] || !mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ message: 'Invalid item.' });
    const Model = models[type];
    const doc = await Model.findOne({ _id: id, [owned[type]]: req.teacher._id });
    if (!doc) return res.status(404).json({ message: 'Item not found.' });
    if (req.method === 'DELETE' && req.query.permanent === 'true') await Model.deleteOne({ _id: id });
    else if (req.method === 'DELETE') { doc.deletedAt = new Date(); if ('isActive' in doc) doc.isActive = false; await doc.save(); }
    else { doc.deletedAt = null; if ('isActive' in doc) doc.isActive = true; await doc.save(); }
    res.json({ message: req.method === 'DELETE' ? 'Item deleted.' : 'Item restored.' });
  } catch (e) { next(e); }
};
module.exports = { listRecycleBin, setDeleted };
