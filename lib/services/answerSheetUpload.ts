import crypto from 'crypto';
import Submission from '@/lib/db/models/Submission';
import { commitSubmissionToBlockchain } from '@/lib/blockchain/examContract';
import { generateSubmissionId } from '@/lib/utils/idGenerator';

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
const MAX_FILE_SIZE = 10 * 1024 * 1024;

/** An upload problem the caller can show to the user, with its HTTP status. */
export class AnswerSheetUploadError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** True when the student belongs to the class the test was set for. */
export function isStudentEligibleForTest(student: any, test: any): boolean {
  return (
    student.department === test.department &&
    student.year === test.year &&
    (test.division === 'ALL' || test.division === student.division)
  );
}

/**
 * Hash an answer sheet, commit the hash on-chain, then save the submission.
 *
 * An on-chain record cannot be removed, so everything that can fail is checked
 * before the commit.
 */
export async function recordAnswerSheet(params: {
  test: any;
  student: any;
  file: File;
  uploadedBy: string;
}) {
  const { test, student, file, uploadedBy } = params;

  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new AnswerSheetUploadError('Invalid file type. Only PDF, JPEG and PNG are allowed', 400);
  }
  if (file.size === 0) {
    throw new AnswerSheetUploadError('The selected file is empty', 400);
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new AnswerSheetUploadError('File exceeds 10MB limit', 400);
  }
  if (!isStudentEligibleForTest(student, test)) {
    throw new AnswerSheetUploadError('This student does not belong to the class for this test', 400);
  }
  if (!test.blockchainExamId) {
    throw new AnswerSheetUploadError('This test has no blockchain exam ID', 400);
  }
  if (await Submission.exists({ studentId: student.userId, testId: test.testId })) {
    throw new AnswerSheetUploadError('An answer sheet is already uploaded for this student and test', 409);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const submissionId = generateSubmissionId(student.userId, test.testId);

  const submission: any = new Submission({
    submissionId,
    blockchainExamId: test.blockchainExamId,
    testId: test.testId,
    studentId: student.userId,
    department: student.department,
    year: student.year,
    division: student.division,
    subject: test.subject,
    // TODO: Replace this with S3 / Cloud storage in production
    answerSheetUrl: `data:${file.type};base64,${buffer.toString('base64')}`,
    fileHash,
    fileName: file.name,
    fileType: file.type,
    fileSize: file.size,
    uploadedBy,
    status: 'uploaded',
  });
  await submission.validate();

  submission.blockchainTxHash = await commitSubmissionToBlockchain(
    test.blockchainExamId,
    submissionId,
    fileHash
  );

  try {
    await submission.save();
  } catch (error: any) {
    if (error.code === 11000) {
      throw new AnswerSheetUploadError('An answer sheet is already uploaded for this student and test', 409);
    }
    throw error;
  }

  return submission;
}
