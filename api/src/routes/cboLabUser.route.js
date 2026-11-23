const { Router } = require('express');
const { protectUser } = require('../middleware/user.middleware.js');
const { handleCboLabUpload } = require('../middleware/multer.middleware.js');
const cboLab = require('../controllers/cboLab.controller.js');

const router = Router();
router.use(protectUser);

router.get('/', cboLab.getMyLabs);
router.post('/', cboLab.createLab);
router.post('/join', cboLab.joinLab);
router.get('/:labId/activity', cboLab.getActivity);
router.get('/:labId/search', cboLab.searchLab);
router.patch('/:labId', cboLab.updateLabProfile);
router.get('/:labId', cboLab.getLabDetails);
router.get('/:labId/messages', cboLab.getMessages);
router.post('/:labId/messages', handleCboLabUpload, cboLab.createMessage);
router.patch('/:labId/messages/:messageId', cboLab.updateMessage);
router.delete('/:labId/messages/:messageId', cboLab.deleteMessage);
router.post('/:labId/messages/:messageId/reactions', cboLab.toggleReaction);
router.get('/:labId/events', cboLab.streamEvents);
router.post('/:labId/read', cboLab.markRead);
router.post('/:labId/tasks', cboLab.addTask);
router.patch('/:labId/tasks/:taskId', cboLab.updateTask);
router.post('/:labId/announcements', cboLab.createAnnouncement);
router.post('/:labId/files', handleCboLabUpload, cboLab.uploadLabFiles);
router.get('/:labId/files/:fileId/download', cboLab.downloadLabFile);
router.delete('/:labId/files/:fileId', cboLab.deleteLabFile);
router.get('/:labId/invite-code', cboLab.getCurrentInviteCode);
router.post('/:labId/invite-code', cboLab.rotateInviteCode);
router.delete('/:labId/invite-code', cboLab.revokeInviteCode);
router.patch('/:labId/archive', cboLab.archiveLab);
router.delete('/:labId/members/:memberId', cboLab.removeMember);
router.post('/:labId/leave', cboLab.leaveLab);

module.exports = router;
