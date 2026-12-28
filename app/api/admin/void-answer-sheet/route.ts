import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/mongodb';
import User from '@/lib/db/models/User';
import Submission from '@/lib/db/models/Submission';
import Evaluation from '@/lib/db/models/Evaluation';
import VoidedSubmission from '@/lib/db/models/VoidedSubmission';
import { AuditEventType } from '@/lib/db/models/AuditLog';
import { getUserFromHeaders, isAdmin } from '@/lib/utils/auth';
import { generateSessionId, logAuditEvent } from '@/lib/utils/auditLogger';

const EVALUATION_STARTED = 'Evaluation has already started, so this sheet can no longer be voided';

// Withdraw a wrongly uploaded sheet so the correct one can be uploaded
export async function POST(request: NextRequest) {
  try {
    const currentUser = getUserFromHeaders(request.headers);
    if (!currentUser || !isAdmin(currentUser)) {
      return NextResponse.json(
        { error: 'Unauthorized. Only admins can void answer sheets.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const submissionId = body?.submissionId;
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';

    if (typeof submissionId !== 'string' || !submissionId) {
      return NextResponse.json({ error: 'Submission ID is required' }, { status: 400 });
    }
    if (reason.length < 5 || reason.length > 500) {
      return NextResponse.json({ error: 'Reason must be between 5 and 500 characters' }, { status: 400 });
    }

    await connectDB();

    const [admin, submission] = await Promise.all([
      User.findOne({ userId: currentUser.userId, role: 'admin' }),
      Submission.findOne({ submissionId }).lean() as Promise<any>,
    ]);
    if (!admin) return NextResponse.json({ error: 'Admin not found' }, { status: 404 });
    if (!submission) return NextResponse.json({ error: 'Submission not found' }, { status: 404 });

    if (submission.status !== 'uploaded' || (await Evaluation.exists({ submissionId }))) {
      return NextResponse.json({ error: EVALUATION_STARTED }, { status: 409 });
    }

    // Archive first, so a failure in between never loses the sheet
    await VoidedSubmission.updateOne(
      { submissionId: submission.submissionId },
      {
        $set: {
          testId: submission.testId,
          studentId: submission.studentId,
          submission,
          reason,
          voidedBy: admin.userId,
          voidedAt: new Date(),
        },
      },
      { upsert: true }
    );

    // The status condition stops a sheet a teacher just started from being removed
    const removed = await Submission.findOneAndDelete({ _id: submission._id, status: 'uploaded' });
    if (!removed) {
      if (await Submission.exists({ _id: submission._id })) {
        await VoidedSubmission.deleteOne({ submissionId: submission.submissionId });
        return NextResponse.json({ error: EVALUATION_STARTED }, { status: 409 });
      }
      return NextResponse.json({ error: 'This sheet is already voided' }, { status: 409 });
    }

    const student = await User.findOne({ userId: submission.studentId }).select('name');
    await logAuditEvent({
      eventType: AuditEventType.ANSWER_SHEET_VOIDED,
      userId: admin.userId,
      userRole: 'admin',
      userName: admin.name,
      department: submission.department,
      sessionId: generateSessionId(),
      submissionId: submission.submissionId,
      testId: submission.testId,
      studentId: submission.studentId,
      studentName: student?.name,
      subject: submission.subject,
      year: submission.year,
      division: submission.division,
      deviceInfo: (request.headers.get('user-agent') || 'Unknown').substring(0, 200),
      ipAddress:
        request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'Unknown',
      notes: reason,
      metadata: { fileHash: submission.fileHash, blockchainTxHash: submission.blockchainTxHash },
    });

    return NextResponse.json({
      success: true,
      message: 'Answer sheet voided. You can now upload the correct one.',
    });
  } catch (error: any) {
    console.error('Void answer sheet error:', error);
    return NextResponse.json(
      { error: 'Internal server error', message: error.message },
      { status: 500 }
    );
  }
}
