const mongoose = require('mongoose');
const PaymentModel = require('../../models/payment.model.js');
const StudentModel = require('../../models/student.model.js');
const GuardianModel = require('../../models/guardian.model.js');
const { UserModel } = require('../../models/user.model.js');
const mailer = require('../../utils/Mailer.js');
const { invoiceIssuedEmail } = require('../../utils/emailTemplates.js');
const ENV = require('../../config/env.js');
const stripeService = require('../../services/stripe.service.js');
const {
    resolvePurpose,
    serializePayment,
    paymentPopulate,
    PURPOSE_LABELS,
    personName,
} = require('../../utils/payment.helpers.js');

const formatMoney = (amount) =>
    `KSh ${new Intl.NumberFormat('en-KE', {
        maximumFractionDigits: 2,
    }).format(Number(amount) || 0)}`;

const formatDateLabel = (date) => {
    if (!date) return '';
    return new Date(date).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
};

const loadPayment = async (id) => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        const error = new Error('Invalid payment ID');
        error.statusCode = 400;
        throw error;
    }

    const payment = await PaymentModel.findById(id).populate(paymentPopulate);
    if (!payment || !payment.isActive) {
        const error = new Error('Payment not found');
        error.statusCode = 404;
        throw error;
    }
    return payment;
};

const syncPaymentWithStripe = async (payment) => {
    if (!payment.stripeInvoiceId || payment.status === 'paid') {
        return payment;
    }

    try {
        const invoice = await stripeService.retrieveInvoice(
            payment.stripeInvoiceId,
        );
        stripeService.applyInvoiceToPayment(payment, invoice);
        await payment.save();
    } catch (error) {
        console.warn('Stripe sync skipped:', error.message);
    }

    return payment;
};

const sendInvoiceEmail = async (payment) => {
    const guardianUser = payment.guardian?.user;
    if (!guardianUser?.email) return false;

    const studentName = personName(payment.student) || 'your student';
    // Send guardians into the app so Pay uses Checkout (success/failure return pages).
    const dashboardUrl = ENV.FRONTEND_URL
        ? `${ENV.FRONTEND_URL.replace(/\/$/, '')}/dashboard/payments`
        : '';
    const payUrl = dashboardUrl;

    const template = invoiceIssuedEmail({
        firstName: guardianUser.firstName,
        studentName,
        title: payment.title,
        feeType: PURPOSE_LABELS[payment.purpose] || payment.purpose,
        amountLabel: formatMoney(payment.amount),
        dueDateLabel: formatDateLabel(payment.dueDate),
        payUrl,
        dashboardUrl,
    });

    await mailer.sendEmail({
        to: guardianUser.email,
        subject: template.subject,
        html: template.html,
        text: template.text,
    });

    return true;
};

const createInvoice = async (req, res, next) => {
    try {
        const {
            studentId,
            title,
            feeType,
            purpose,
            description,
            amount,
            term,
            academicYear,
            dueDate,
            notes,
        } = req.body;

        if (!studentId || !mongoose.Types.ObjectId.isValid(studentId)) {
            return res.status(400).json({ message: 'Valid studentId is required' });
        }

        if (!title?.trim()) {
            return res.status(400).json({ message: 'Title is required' });
        }

        const amountNumber = Number(amount);
        if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
            return res.status(400).json({ message: 'Amount must be greater than 0' });
        }

        const resolvedPurpose = resolvePurpose(purpose || feeType);
        if (!resolvedPurpose) {
            return res.status(400).json({ message: 'Valid fee type / purpose is required' });
        }

        const student = await StudentModel.findById(studentId)
            .populate({
                path: 'user',
                select: 'firstName lastName email photo isActive isDeleted',
            })
            .populate({
                path: 'guardian',
                populate: {
                    path: 'user',
                    select: 'firstName lastName email photo isActive isDeleted',
                },
            });

        if (!student || !student.user || student.user.isDeleted) {
            return res.status(404).json({ message: 'Student not found' });
        }

        if (!student.guardian || !student.guardian.user) {
            return res.status(400).json({
                message:
                    'This student has no guardian. Link a guardian before creating an invoice.',
            });
        }

        if (student.guardian.user.isDeleted || student.guardian.user.isActive === false) {
            return res.status(400).json({
                message: 'The linked guardian account is inactive.',
            });
        }

        const payment = await PaymentModel.create({
            student: student._id,
            guardian: student.guardian._id,
            class: student.class || undefined,
            title: title.trim(),
            purpose: resolvedPurpose,
            description: description?.trim() || notes?.trim() || '',
            amount: amountNumber,
            amountPaid: 0,
            currency: 'KES',
            method: 'stripe',
            status: 'pending',
            term: term?.trim() || '',
            academicYear: academicYear?.trim() || '',
            dueDate: dueDate ? new Date(dueDate) : undefined,
            notes: notes?.trim() || '',
        });

        let stripeInvoice;
        try {
            const customer = await stripeService.getOrCreateCustomer({
                guardian: student.guardian,
                guardianUser: student.guardian.user,
            });

            stripeInvoice = await stripeService.createAndFinalizeInvoice({
                customerId: customer.id,
                payment,
                studentName: personName(student),
            });

            stripeService.applyInvoiceToPayment(payment, stripeInvoice);
            await payment.save();
        } catch (stripeError) {
            payment.status = 'failed';
            payment.notes = [
                payment.notes,
                `Stripe error: ${stripeError.message}`,
            ]
                .filter(Boolean)
                .join('\n')
                .slice(0, 500);
            await payment.save();

            const error = new Error(
                stripeError.message || 'Failed to create Stripe invoice',
            );
            error.statusCode = stripeError.statusCode || 502;
            throw error;
        }

        const populated = await PaymentModel.findById(payment._id).populate(
            paymentPopulate,
        );

        let emailSent = false;
        try {
            emailSent = await sendInvoiceEmail(populated);
        } catch (emailError) {
            console.warn('Invoice email failed:', emailError.message);
        }

        res.status(201).json({
            message: 'Invoice created successfully',
            payment: serializePayment(populated),
            emailSent,
            hostedInvoiceUrl: populated.stripeHostedInvoiceUrl || null,
        });
    } catch (error) {
        if (error.statusCode) res.status(error.statusCode);
        next(error);
    }
};

const getPayments = async (req, res, next) => {
    try {
        const { search, status, purpose, feeType, studentId, guardianId } =
            req.query;
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const perPage = Math.min(100, Math.max(1, Number.parseInt(req.query.perPage, 10) || 50));
        const filter = { isActive: true };

        if (studentId && mongoose.Types.ObjectId.isValid(studentId)) {
            filter.student = studentId;
        }
        if (guardianId && mongoose.Types.ObjectId.isValid(guardianId)) {
            filter.guardian = guardianId;
        }

        const resolvedPurpose = resolvePurpose(purpose || feeType);
        if (resolvedPurpose) filter.purpose = resolvedPurpose;

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (status === 'Overdue') {
            filter.status = { $in: ['pending', 'partial'] };
            filter.dueDate = { $lt: today };
        } else if (status && status !== 'All') {
            filter.status = String(status).toLowerCase();
        }

        if (search?.trim()) {
            const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(escaped, 'i');
            const matchingUsers = await UserModel.find({
                role: { $in: ['student', 'guardian'] },
                $or: [
                    { firstName: regex },
                    { lastName: regex },
                    { email: regex },
                    { $expr: { $regexMatch: { input: { $concat: [{ $ifNull: ['$firstName', ''] }, ' ', { $ifNull: ['$lastName', ''] }] }, regex: escaped, options: 'i' } } },
                ],
            }).select('_id role').lean();
            const studentUserIds = matchingUsers.filter((user) => user.role === 'student').map((user) => user._id);
            const guardianUserIds = matchingUsers.filter((user) => user.role === 'guardian').map((user) => user._id);
            const [students, guardians] = await Promise.all([
                studentUserIds.length ? StudentModel.find({ user: { $in: studentUserIds } }).select('_id').lean() : [],
                guardianUserIds.length ? GuardianModel.find({ user: { $in: guardianUserIds } }).select('_id').lean() : [],
            ]);
            const paymentSearch = [
                { title: regex }, { purpose: regex }, { term: regex },
                { academicYear: regex }, { status: regex },
                { transactionId: regex }, { notes: regex },
                ...(students.length ? [{ student: { $in: students.map((item) => item._id) } }] : []),
                ...(guardians.length ? [{ guardian: { $in: guardians.map((item) => item._id) } }] : []),
            ];
            if (mongoose.Types.ObjectId.isValid(search.trim())) {
                paymentSearch.push({ _id: search.trim() });
            }
            filter.$or = paymentSearch;
        }

        const [count, summaryRows, payments] = await Promise.all([
            PaymentModel.countDocuments(filter),
            PaymentModel.aggregate([
                { $match: filter },
                { $group: {
                    _id: null,
                    totalCollected: { $sum: '$amountPaid' },
                    outstanding: { $sum: { $cond: [{ $gt: [{ $subtract: ['$amount', '$amountPaid'] }, 0] }, { $subtract: ['$amount', '$amountPaid'] }, 0] } },
                    overdueCount: { $sum: { $cond: [{ $and: [{ $in: ['$status', ['pending', 'partial']] }, { $lt: ['$dueDate', today] }] }, 1, 0] } },
                    paidCount: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
                } },
            ]),
            PaymentModel.find(filter)
                .populate(paymentPopulate)
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * perPage)
                .limit(perPage)
                .lean(),
        ]);
        const summary = summaryRows[0] || {};
        const serialized = payments.map(serializePayment);
        const stats = {
            totalCollected: summary.totalCollected || 0,
            outstanding: summary.outstanding || 0,
            overdueCount: summary.overdueCount || 0,
            paidCount: summary.paidCount || 0,
        };

        res.json({
            count,
            page,
            perPage,
            totalPages: Math.ceil(count / perPage),
            stats,
            payments: serialized,
        });
    } catch (error) {
        next(error);
    }
};

const getPaymentById = async (req, res, next) => {
    try {
        let payment = await loadPayment(req.params.id);
        payment = await syncPaymentWithStripe(payment);
        const populated = await PaymentModel.findById(payment._id).populate(
            paymentPopulate,
        );

        res.json({ payment: serializePayment(populated) });
    } catch (error) {
        if (error.statusCode) res.status(error.statusCode);
        next(error);
    }
};

const updatePayment = async (req, res, next) => {
    try {
        const payment = await loadPayment(req.params.id);
        const { notes, term, academicYear, dueDate } = req.body;

        if (notes !== undefined) payment.notes = String(notes).trim();
        if (term !== undefined) payment.term = String(term).trim();
        if (academicYear !== undefined) {
            payment.academicYear = String(academicYear).trim();
        }
        if (dueDate !== undefined) {
            payment.dueDate = dueDate ? new Date(dueDate) : undefined;
        }

        await payment.save();
        const populated = await PaymentModel.findById(payment._id).populate(
            paymentPopulate,
        );

        res.json({
            message: 'Payment updated successfully',
            payment: serializePayment(populated),
        });
    } catch (error) {
        if (error.statusCode) res.status(error.statusCode);
        next(error);
    }
};

const cancelPayment = async (req, res, next) => {
    try {
        const payment = await loadPayment(req.params.id);

        if (payment.status === 'paid') {
            return res
                .status(400)
                .json({ message: 'Paid invoices cannot be cancelled' });
        }

        if (payment.status === 'cancelled') {
            return res.status(400).json({ message: 'Invoice is already cancelled' });
        }

        if (payment.stripeInvoiceId) {
            try {
                const voided = await stripeService.voidInvoice(
                    payment.stripeInvoiceId,
                );
                stripeService.applyInvoiceToPayment(payment, voided);
            } catch (stripeError) {
                // Still cancel locally if Stripe invoice is already unusable.
                console.warn('Stripe void failed:', stripeError.message);
                payment.status = 'cancelled';
            }
        } else {
            payment.status = 'cancelled';
        }

        await payment.save();
        const populated = await PaymentModel.findById(payment._id).populate(
            paymentPopulate,
        );

        res.json({
            message: 'Invoice cancelled successfully',
            payment: serializePayment(populated),
        });
    } catch (error) {
        if (error.statusCode) res.status(error.statusCode);
        next(error);
    }
};

const resendInvoice = async (req, res, next) => {
    try {
        let payment = await loadPayment(req.params.id);

        if (
            payment.$isDefault?.('currency') ||
            String(payment.currency || '').toUpperCase() !== 'KES'
        ) {
            return res.status(409).json({
                message:
                    'This older invoice must be cancelled and reissued in Kenyan shillings before it can be resent.',
            });
        }

        payment = await syncPaymentWithStripe(payment);

        if (payment.status === 'paid') {
            return res
                .status(400)
                .json({ message: 'This invoice is already paid' });
        }
        if (payment.status === 'cancelled') {
            return res
                .status(400)
                .json({ message: 'Cancelled invoices cannot be resent' });
        }

        const populated = await PaymentModel.findById(payment._id).populate(
            paymentPopulate,
        );

        const emailSent = await sendInvoiceEmail(populated);

        res.json({
            message: emailSent
                ? 'Invoice email resent to guardian'
                : 'No guardian email available',
            emailSent,
            payment: serializePayment(populated),
            hostedInvoiceUrl: populated.stripeHostedInvoiceUrl || null,
        });
    } catch (error) {
        if (error.statusCode) res.status(error.statusCode);
        next(error);
    }
};

module.exports = {
    createInvoice,
    getPayments,
    getPaymentById,
    updatePayment,
    cancelPayment,
    resendInvoice,
};
