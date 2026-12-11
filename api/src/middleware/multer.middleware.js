/**
 * File upload middleware for the school webapp API.
 *
 * Flow used across the project:
 * 1. Route middleware (handleTeacherUpload, handleLessonUpload, etc.)
 *    → Multer reads multipart/form-data from the request into memory (req.files).
 * 2. Controllers call uploadFiles / uploadFileList
 *    → Files are sent from memory to Cloudinary; URLs are saved in MongoDB.
 * 3. On update/delete/error, controllers call deleteFromCloudinaryMany
 *    → Old or orphaned Cloudinary files are removed.
 *
 * Used by: admin routes (teachers, students, guardians, classes, admin photo),
 * teacher routes (lessons, homework), and user routes (complaints).
 */

const crypto = require('crypto');
const path = require('path');
const multer = require('multer');
const sharp = require('sharp');
const cloudinary = require('../config/cloudinary.js');

// MIME types allowed for teacher / student / guardian / class / complaint uploads.
const ALLOWED_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/jpg',
    'application/pdf',
];

// Keep files in RAM (file.buffer) instead of writing to disk.
// Controllers then stream those buffers straight to Cloudinary.
const storage = multer.memoryStorage();

/**
 * Fast preliminary MIME check; the shared route wrapper validates extensions
 * and file signatures from the completed buffer before anything is stored.
 */
const fileFilter = (_req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) {
        cb(null, true); // accept file
        return;
    }
    cb(new Error('Only images and PDF files are allowed')); // reject file
};

// Shared Multer instance: memory storage, 5MB max, image/PDF only.
// Reused by teacher, class, student, guardian, and complaint field configs.
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 10, fields: 60, parts: 70, fieldSize: 1024 * 1024 }, // 5 MB/file; bound multipart memory use
    fileFilter,
});

/**
 * Multer field map for teacher create/update (admin routes).
 * Expects named form fields matching what the admin frontend sends:
 * picture, up to 3 qualification docs, and ID front/back.
 */
const uploadTeacherFiles = upload.fields([
    { name: 'picture', maxCount: 1 },
    { name: 'qualification0', maxCount: 1 },
    { name: 'qualification1', maxCount: 1 },
    { name: 'qualification2', maxCount: 1 },
    { name: 'idFront', maxCount: 1 },
    { name: 'idBack', maxCount: 1 },
]);

/**
 * Uploads one in-memory Multer file to Cloudinary and returns its secure HTTPS URL.
 *
 * @param {object} file - Multer file object (has buffer, mimetype, originalname)
 * @param {string} folder - Subfolder under school-webapp/ (e.g. 'teachers', 'students')
 * @returns {Promise<string>} Cloudinary secure_url to store in the database
 *
 * Images use resource_type "image"; PDFs/docs use "raw".
 * Controllers (teacher, student, class, etc.) call this via uploadFiles / uploadFileList.
 */
const uploadToCloudinary = (file, folder = 'teachers') =>
    new Promise((resolve, reject) => {
        const isImage = String(file.mimetype || '').startsWith('image/');

        cloudinary.uploader
            .upload_stream(
                {
                    folder: `school-webapp/${folder}`,
                    resource_type: isImage ? 'image' : 'raw',
                    // Never expose or reuse a user-supplied filename as the storage key.
                    public_id: `${crypto.randomUUID()}${isImage ? '' : path.extname(file.originalname || '').toLowerCase()}`,
                    use_filename: false,
                    unique_filename: false,
                    overwrite: false,
                },
                (error, result) => {
                    if (error) reject(error);
                    else resolve(result.secure_url);
                }
            )
            .end(file.buffer); // push the in-memory buffer into the upload stream
    });

// Broader MIME list for lesson/homework materials (Office docs + plain text too).
const LESSON_ALLOWED_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/jpg',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
];

// Separate Multer config for lessons/homework: same memory storage, larger 10MB limit.
const lessonUpload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024, files: 10, fields: 30, parts: 40, fieldSize: 1024 * 1024 }, // 10 MB/file; bounded multipart request
    fileFilter: (_req, file, cb) => {
        if (LESSON_ALLOWED_TYPES.includes(file.mimetype)) {
            cb(null, true);
            return;
        }
        cb(
            new Error(
                'Only images, PDFs, Word, PowerPoint, Excel, and text files are allowed'
            )
        );
    },
});

/**
 * Accepts up to 10 files under the form field name "materials".
 * Used on teacher lesson and homework create/update routes.
 * After this runs, req.files is an array (not an object of named fields).
 */
const uploadLessonFiles = lessonUpload.array('materials', 10);

/**
 * Uploads an array of Multer files to Cloudinary in parallel.
 *
 * Used by lesson & homework controllers because those routes use .array(),
 * so req.files is [file, file, ...] instead of { fieldName: [file] }.
 *
 * @param {Array} files - Array from req.files after handleLessonUpload
 * @param {string} folder - Cloudinary subfolder (e.g. 'lessons', 'homeworks')
 * @returns {Promise<string[]>} Array of secure URLs
 */
const uploadFileList = async (files = [], folder = 'lessons') => {
    const list = Array.isArray(files) ? files : [];
    return Promise.all(list.map((file) => uploadToCloudinary(file, folder)));
};

/**
 * Multer field map for class cover image (admin class create/update).
 */
const uploadClassFiles = upload.fields([
    { name: 'coverImage', maxCount: 1 },
]);

/**
 * Multer field map for student enrollment (admin student create/update).
 * Includes student photo/IDs and optional guardian photo/IDs in one request
 * (admin can create student + guardian together).
 */
const uploadStudentFiles = upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'idFront', maxCount: 1 },
    { name: 'idBack', maxCount: 1 },
    { name: 'guardianPhoto', maxCount: 1 },
    { name: 'guardianIdFront', maxCount: 1 },
    { name: 'guardianIdBack', maxCount: 1 },
]);

/**
 * Multer field map for standalone guardian create/update (admin routes).
 */
const uploadGuardianFiles = upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'idFront', maxCount: 1 },
    { name: 'idBack', maxCount: 1 },
]);

/**
 * Multer field map for complaint photo evidence (user complaint routes).
 */
const uploadComplaintFiles = upload.fields([
    { name: 'photoEvidence', maxCount: 1 },
]);

/**
 * Uploads named Multer fields to Cloudinary and returns { fieldName: url }.
 *
 * Used by admin/user controllers after handle*Upload middleware, where
 * req.files looks like: { picture: [file], idFront: [file], ... }.
 *
 * @param {object} files - req.files object from Multer .fields()
 * @param {string} folder - Cloudinary subfolder (teachers, students, classes, ...)
 * @returns {Promise<object>} Map of field name → Cloudinary URL
 *
 * Example: uploadFiles(req.files, 'students')
 *   → { photo: 'https://...', idFront: 'https://...', ... }
 */
const uploadFiles = async (files = {}, folder = 'teachers') => {
    const uploaded = {};

    // Flat-map every field's file list into parallel upload tasks
    const tasks = Object.entries(files).flatMap(([field, fileList]) =>
        (fileList || []).map(async (file) => {
            uploaded[field] = await uploadToCloudinary(file, folder);
        })
    );

    await Promise.all(tasks);
    return uploaded;
};

/**
 * Parses a Cloudinary URL to get publicId + resourceType needed for deletion.
 *
 * Example URL:
 *   https://res.cloudinary.com/.../image/upload/v123/school-webapp/teachers/photo.jpg
 * → { publicId: 'school-webapp/teachers/photo', resourceType: 'image' }
 *
 * Returns null if the string is not a Cloudinary URL (so we never try to delete local/dummy paths).
 */
const getCloudinaryMeta = (url) => {
    if (!url || typeof url !== 'string' || !url.includes('res.cloudinary.com')) {
        return null;
    }

    // PDFs/docs were uploaded as "raw"; images as "image"
    const resourceType = url.includes('/raw/upload/') ? 'raw' : 'image';
    const afterUpload = url.split('/upload/').pop();

    if (!afterUpload) return null;

    // Strip version segment (v123456/) then drop the file extension for public_id
    const path = afterUpload.replace(/^v\d+\//, '');
    const dotIndex = path.lastIndexOf('.');
    const publicId = dotIndex > -1 ? path.slice(0, dotIndex) : path;

    return { publicId, resourceType };
};

/**
 * Deletes one file from Cloudinary by its full secure URL.
 * Failures are logged but not thrown — so a DB update can still succeed
 * even if Cloudinary cleanup fails.
 */
const deleteFromCloudinary = async (url) => {
    const meta = getCloudinaryMeta(url);
    if (!meta) return;

    try {
        await cloudinary.uploader.destroy(meta.publicId, {
            resource_type: meta.resourceType,
        });
    } catch (error) {
        console.error('Cloudinary delete failed:', error.message);
    }
};

/**
 * Deletes many Cloudinary URLs in parallel (deduped).
 *
 * Controllers use this to:
 * - remove old photos when a profile is updated
 * - roll back new uploads if create/update fails mid-way
 * - clean removed lesson/homework materials
 *
 * @param {string[]} urls - Cloudinary secure URLs (or falsy values, which are skipped)
 */
const deleteFromCloudinaryMany = async (urls = []) => {
    const unique = [...new Set(urls.filter(Boolean))];
    await Promise.all(unique.map(deleteFromCloudinary));
};

const deleteFromCloudinaryManyStrict = async (urls = []) => {
    const unique = [...new Set(urls.filter(Boolean))];
    await Promise.all(unique.map(async (url) => {
        const meta = getCloudinaryMeta(url);
        if (!meta) return;
        const result = await cloudinary.uploader.destroy(meta.publicId, { resource_type: meta.resourceType });
        if (!['ok', 'not found'].includes(result?.result)) throw new Error(`Cloudinary deletion returned ${result?.result || 'no result'}.`);
    }));
};

/**
 * Express middleware for admin teacher routes (POST/PUT /admin/teachers...).
 * Runs Multer, rejects content/type mismatches before controllers reach Cloudinary.
 */
const withUploadValidation = (middleware) => (req, res, next) => {
    middleware(req, res, async (error) => {
        if (error) return res.status(400).json({ message: error.message || 'File upload failed' });
        const files = req.file
            ? [req.file]
            : Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat();
        try {
            for (const file of files) {
                if (!isValidUploadedFile(file)) {
                    return res.status(400).json({ message: 'A file extension or browser MIME type did not match the file contents, or the file is not a supported format.' });
                }
                if (String(file.mimetype).startsWith('image/')) await decodeAndReencodeImage(file);
            }
        } catch (validationError) {
            return res.status(400).json({ message: validationError.message || 'The uploaded image could not be decoded safely.' });
        }
        next();
    });
};

const handleTeacherUpload = withUploadValidation(uploadTeacherFiles);

/**
 * Express middleware for admin class routes (POST/PATCH /admin/classes...).
 * Accepts coverImage; class controller then uploads it via uploadFiles(..., 'classes').
 */
const handleClassUpload = withUploadValidation(uploadClassFiles);

/**
 * Express middleware for admin student routes (POST/PATCH /admin/students...).
 * Accepts student + guardian file fields; student controller uploads to 'students' folder.
 */
const handleStudentUpload = withUploadValidation(uploadStudentFiles);

/**
 * Express middleware for admin guardian routes (POST/PATCH /admin/guardians...).
 * Guardian controller uploads accepted files via uploadFiles(..., 'guardians').
 */
const handleGuardianUpload = withUploadValidation(uploadGuardianFiles);

/**
 * Express middleware for user complaint routes (POST/PATCH /user/complaint...).
 * Accepts photoEvidence; user controller uploads via uploadFiles(..., 'complaints').
 */
const handleComplaintUpload = withUploadValidation(uploadComplaintFiles);

/**
 * Express middleware for teacher lesson routes (POST/PATCH /teacher/lessons...).
 * Accepts up to 10 "materials" files; lesson controller uses uploadFileList(..., 'lessons').
 */
const handleLessonUpload = withUploadValidation(uploadLessonFiles);

/**
 * Same as handleLessonUpload — homework reuses the lesson materials Multer config.
 * Wired on teacher homework routes; controller uploads with uploadFileList(..., 'homeworks').
 */
const handleHomeworkUpload = handleLessonUpload;

// Image-only MIME types for admin profile photo updates.
const IMAGE_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/jpg',
];

// Multer config that only allows images (no PDFs) for user/admin profile photos.
const imageUpload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 30, parts: 32, fieldSize: 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (IMAGE_TYPES.includes(file.mimetype)) {
            cb(null, true);
            return;
        }
        cb(new Error('Only JPEG, PNG, and WebP images are allowed'));
    },
});

/**
 * Accepts a single "photo" field for admin profile picture updates.
 */
const uploadUserPhoto = imageUpload.fields([{ name: 'photo', maxCount: 1 }]);

/**
 * Express middleware for PATCH /admin/me/photo.
 * Admin controller then uploads via uploadFiles(req.files, 'admins') and
 * deletes the previous photo with deleteFromCloudinaryMany.
 */
const handleUserPhotoUpload = withUploadValidation(uploadUserPhoto);

const cboLabUpload = lessonUpload.array('materials', 5);
const CBO_LAB_EXTENSIONS = {
    '.jpg': ['image/jpeg', 'image/jpg'], '.jpeg': ['image/jpeg', 'image/jpg'],
    '.png': ['image/png'], '.webp': ['image/webp'], '.pdf': ['application/pdf'],
    '.doc': ['application/msword'],
    '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    '.ppt': ['application/vnd.ms-powerpoint'],
    '.pptx': ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    '.xls': ['application/vnd.ms-excel'],
    '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    '.txt': ['text/plain'],
};

const hasOfficeZipParts = (buffer, requiredPart) => {
    if (buffer.length < 22 || buffer.subarray(0, 4).toString() !== 'PK\u0003\u0004') return false;
    const lowerBound = Math.max(0, buffer.length - 65557);
    let endRecord = -1;
    for (let offset = buffer.length - 22; offset >= lowerBound; offset -= 1) {
        if (buffer.readUInt32LE(offset) === 0x06054b50) { endRecord = offset; break; }
    }
    if (endRecord < 0) return false;
    const entryCount = buffer.readUInt16LE(endRecord + 10);
    const directorySize = buffer.readUInt32LE(endRecord + 12);
    const directoryOffset = buffer.readUInt32LE(endRecord + 16);
    if (!entryCount || entryCount > 4096 || directoryOffset + directorySize > endRecord) return false;

    const names = new Set();
    let cursor = directoryOffset;
    for (let index = 0; index < entryCount; index += 1) {
        if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) return false;
        const nameLength = buffer.readUInt16LE(cursor + 28);
        const extraLength = buffer.readUInt16LE(cursor + 30);
        const commentLength = buffer.readUInt16LE(cursor + 32);
        const next = cursor + 46 + nameLength + extraLength + commentLength;
        if (next > buffer.length) return false;
        names.add(buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8'));
        cursor = next;
    }
    return names.has('[Content_Types].xml') && names.has(requiredPart) &&
        ![...names].some((name) => /(^|\/)vbaProject\.bin$/i.test(name));
};

const hasExpectedFileSignature = (file, extension) => {
    const buffer = file.buffer || Buffer.alloc(0);
    if (extension === '.jpg' || extension === '.jpeg') return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (extension === '.png') return buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (extension === '.webp') return buffer.length > 12 && buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP';
    if (extension === '.pdf') return buffer.subarray(0, 1024).includes(Buffer.from('%PDF-')) && buffer.includes(Buffer.from('%%EOF'));
    if (['.doc', '.ppt', '.xls'].includes(extension)) return buffer.length > 512 && buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
    if (['.docx', '.pptx', '.xlsx'].includes(extension)) {
        const requiredPart = extension === '.docx' ? 'word/document.xml' : extension === '.pptx' ? 'ppt/presentation.xml' : 'xl/workbook.xml';
        return hasOfficeZipParts(buffer, requiredPart);
    }
    if (extension === '.txt') {
        if (buffer.includes(0)) return false;
        try { new TextDecoder('utf-8', { fatal: true }).decode(buffer); return true; } catch { return false; }
    }
    return false;
};

const decodeAndReencodeImage = async (file) => {
    const extension = path.extname(String(file.originalname || '')).toLowerCase();
    const allowedFormats = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp' };
    const metadata = await sharp(file.buffer, { failOn: 'error', limitInputPixels: 25_000_000 }).metadata();
    if (!allowedFormats[extension] || metadata.format !== allowedFormats[extension] || !metadata.width || !metadata.height) {
        throw new Error('The uploaded image is damaged or its real format does not match its filename.');
    }
    if (metadata.width > 8000 || metadata.height > 8000 || metadata.width * metadata.height > 25_000_000 || (metadata.pages || 1) > 1) {
        throw new Error('Images must be a single frame and no larger than 8,000 pixels per side or 25 megapixels.');
    }

    const formatOptions = metadata.format === 'jpeg'
        ? { quality: 88, mozjpeg: true }
        : metadata.format === 'webp'
            ? { quality: 88 }
            : { compressionLevel: 9 };
    const sanitized = await sharp(file.buffer, { failOn: 'error', limitInputPixels: 25_000_000 })
        .rotate()
        .resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true })
        .toFormat(metadata.format, formatOptions)
        .toBuffer();
    if (!sanitized.length || sanitized.length > 10 * 1024 * 1024) {
        throw new Error('The processed image is empty or exceeds the 10 MB safety limit.');
    }
    file.buffer = sanitized;
    file.size = sanitized.length;
    file.mimetype = metadata.format === 'jpeg' ? 'image/jpeg' : `image/${metadata.format}`;
};

const isValidUploadedFile = (file) => {
    const extension = path.extname(String(file.originalname || '')).toLowerCase();
    return Boolean(CBO_LAB_EXTENSIONS[extension]?.includes(file.mimetype) && hasExpectedFileSignature(file, extension));
};

const handleCboLabUpload = withUploadValidation(cboLabUpload);

const AI_TUTOR_ALLOWED_TYPES = [
    'application/pdf',
    'text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const aiTutorUpload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 4, parts: 5, fieldSize: 4096 },
    fileFilter: (_req, file, cb) => {
        if (AI_TUTOR_ALLOWED_TYPES.includes(file.mimetype)) return cb(null, true);
        cb(new Error('AI Tutor attachments must be PDF, TXT, or DOCX files.'));
    },
});
const handleAiTutorUpload = withUploadValidation(aiTutorUpload.single('attachment'));

// Public API of this module:
// - handle* = Express route middleware (parse multipart → req.files)
// - uploadFiles / uploadFileList = controller helpers (memory → Cloudinary URLs)
// - deleteFromCloudinaryMany = cleanup helper for updates, deletes, and rollbacks
module.exports = {
    handleTeacherUpload,
    handleClassUpload,
    handleStudentUpload,
    handleGuardianUpload,
    handleComplaintUpload,
    handleLessonUpload,
    handleHomeworkUpload,
    handleCboLabUpload,
    handleAiTutorUpload,
    handleUserPhotoUpload,
    uploadFiles,
    uploadFileList,
    getCloudinaryMeta,
    deleteFromCloudinaryMany,
    deleteFromCloudinaryManyStrict,
};
