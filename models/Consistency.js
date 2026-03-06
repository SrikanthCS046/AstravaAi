// models/Consistency.js
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const ConsistencySchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  learningPath: { type: Schema.Types.ObjectId, ref: 'LearningPath', default: null },
  date: { type: Date, required: true }, // use midnight UTC/local for uniqueness
  status: { type: String, enum: ['completed','partial','missed','proof'], default: 'completed' },
  proofUrl: { type: String, default: null }, // optional hosted proof (S3/local)
  notes: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

ConsistencySchema.index({ user: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('Consistency', ConsistencySchema);