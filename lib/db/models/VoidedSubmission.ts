import mongoose, { Schema } from 'mongoose';

/**
 * Answer sheets an admin uploaded by mistake.
 * Kept apart from `submissions` so the student can be uploaded again and no
 * other query has to filter them out. The original hash also stays on-chain.
 */
const VoidedSubmissionSchema = new Schema(
  {
    submissionId: { type: String, required: true, unique: true },
    testId: { type: String, required: true, index: true },
    studentId: { type: String, required: true, index: true },
    submission: { type: Schema.Types.Mixed, required: true }, // full original record
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    voidedBy: { type: String, required: true },
    voidedAt: { type: Date, default: Date.now, required: true },
  },
  { collection: 'voided_submissions' }
);

const VoidedSubmission =
  mongoose.models.VoidedSubmission || mongoose.model('VoidedSubmission', VoidedSubmissionSchema);

export default VoidedSubmission;
