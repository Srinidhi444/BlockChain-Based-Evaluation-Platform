import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/mongodb';
import User from '@/lib/db/models/User';
import Test from '@/lib/db/models/Test';
import Submission from '@/lib/db/models/Submission';
import { AuditEventType } from '@/lib/db/models/AuditLog';
import { getUserFromHeaders, isAdmin } from '@/lib/utils/auth';
import { generateSessionId, logAuditEvent } from '@/lib/utils/auditLogger';
import { AnswerSheetUploadError, recordAnswerSheet } from '@/lib/services/answerSheetUpload';

// GET                -> all tests
// GET ?testId=TEST_… -> students still awaiting upload, and the sheets already uploaded
export async function GET(request: NextRequest) {
  try {
    const currentUser = getUserFromHeaders(request.headers);
    if (!currentUser || !isAdmin(currentUser)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();

    const testId = new URL(request.url).searchParams.get('testId');

    if (!testId) {
      const tests = await Test.find()
        .select('testId title subject department year division examType examDate totalMarks')
        .sort({ examDate: -1 })
        .lean();
      return NextResponse.json({ success: true, data: { tests } });
    }

    const test = await Test.findOne({ testId });
    if (!test) {
      return NextResponse.json({ error: 'Test not found' }, { status: 404 });
    }

    const classQuery: any = { role: 'student', department: test.department, year: test.year };
    if (test.division !== 'ALL') classQuery.division = test.division;

    const [classStudents, submissions] = await Promise.all([
      User.find(classQuery).select('userId name division').sort({ userId: 1 }).lean(),
      Submission.find({ testId: test.testId })
        .select('submissionId studentId fileName status uploadedAt')
        .sort({ uploadedAt: -1 })
        .lean(),
    ]);
    const uploaded = new Set(submissions.map(s => s.studentId));
    const names = new Map(classStudents.map(s => [s.userId, s.name]));
    const students = classStudents.filter(s => !uploaded.has(s.userId));

    return NextResponse.json({
      success: true,
      data: {
        students,
        uploadedSheets: submissions.map(s => ({ ...s, studentName: names.get(s.studentId) || s.studentId })),
        totalStudents: classStudents.length,
        uploadedCount: classStudents.length - students.length,
      },
    });
  } catch (error: any) {
    console.error('Fetch upload options error:', error);
    return NextResponse.json(
      { error: 'Internal server error', message: error.message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const currentUser = getUserFromHeaders(request.headers);
    if (!currentUser || !isAdmin(currentUser)) {
      return NextResponse.json(
        { error: 'Unauthorized. Only admins can upload answer sheets.' },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const testId = formData.get('testId');
    const studentId = formData.get('studentId');
    const file = formData.get('answerSheet');

    if (typeof testId !== 'string' || typeof studentId !== 'string' || !testId || !studentId || !(file instanceof File)) {
      return NextResponse.json(
        { error: 'Test ID, student ID and answer sheet are required' },
        { status: 400 }
      );
    }

    await connectDB();

    const [admin, test, student] = await Promise.all([
      User.findOne({ userId: currentUser.userId, role: 'admin' }),
      Test.findOne({ testId }),
      User.findOne({ userId: studentId, role: 'student' }),
    ]);
    if (!admin) return NextResponse.json({ error: 'Admin not found' }, { status: 404 });
    if (!test) return NextResponse.json({ error: 'Test not found' }, { status: 404 });
    if (!student) return NextResponse.json({ error: 'Student not found' }, { status: 404 });

    const submission = await recordAnswerSheet({ test, student, file, uploadedBy: admin.userId });

    await logAuditEvent({
      eventType: AuditEventType.ANSWER_SHEET_UPLOADED,
      userId: admin.userId,
      userRole: 'admin',
      userName: admin.name,
      department: test.department,
      sessionId: generateSessionId(),
      submissionId: submission.submissionId,
      testId: test.testId,
      studentId: student.userId,
      studentName: student.name,
      subject: test.subject,
      year: student.year,
      division: student.division,
      academicYear: test.academicYear,
      deviceInfo: (request.headers.get('user-agent') || 'Unknown').substring(0, 200),
      ipAddress:
        request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'Unknown',
      metadata: { fileHash: submission.fileHash, blockchainTxHash: submission.blockchainTxHash },
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Answer sheet uploaded and recorded on blockchain',
        data: {
          submissionId: submission.submissionId,
          studentId: student.userId,
          blockchainExamId: test.blockchainExamId,
          blockchainTxHash: submission.blockchainTxHash,
          fileHash: submission.fileHash,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    if (error instanceof AnswerSheetUploadError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Answer sheet upload error:', error);
    return NextResponse.json(
      { error: 'Internal server error', message: error.message },
      { status: 500 }
    );
  }
}
