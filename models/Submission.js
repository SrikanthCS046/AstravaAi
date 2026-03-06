const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const SubmissionSchema = new Schema({
  competition: { type: Schema.Types.ObjectId, ref: 'Competition' },
  participantEmail: { type: String },
  participantUser: { type: Schema.Types.ObjectId, ref: 'User' },
  answerText: { type: String },
  fileUrl: { type: String }, // if you want to store uploads or S3 link
  score: { type: Number, default: 0 },
  submittedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Submission', SubmissionSchema);