const mongoose = require('mongoose');

const QuestionSchema = new mongoose.Schema({
  id:           { type: String },
  question:     { type: String },
  type:         { type: String, enum: ['mcq', 'open'], default: 'open' },
  options:      [String],
  correctIndex: Number,
  hint:         String,
  difficulty:   { type: String, enum: ['easy','medium','hard'], default: 'medium' },
  maxScore:     { type: Number, default: 10 }
});

const AnswerSchema = new mongoose.Schema({
  questionId:   String,
  answerText:   String,
  score:        { type: Number, default: 0 },
  feedback:     String,
  submittedAt:  Date
});

const ParticipantAnswerSchema = new mongoose.Schema({
  email:        String,
  userId:       mongoose.Schema.Types.ObjectId,
  answers:      [AnswerSchema],
  totalScore:   { type: Number, default: 0 },
  submittedAt:  Date,
  rank:         Number
});

const CompetitionSchema = new mongoose.Schema({
  title:        String,
  inviter:      { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

  participants: [{
    user:       mongoose.Schema.Types.ObjectId,
    email:      String,
    name:       String,
    accepted:   { type: Boolean, default: false }
  }],

  settings: {
    topic:           String,
    durationMinutes: { type: Number, default: 30 }
  },

  questions:        [QuestionSchema],
  questionsGenerated: { type: Boolean, default: false },

  participantAnswers: [ParticipantAnswerSchema],

  winner: {
    email:      String,
    name:       String,
    totalScore: Number,
    margin:     Number
  },

  status:  { type: String, enum: ['pending','active','finished'], default: 'pending' },
  startAt: Date,
  endsAt:  Date
}, { timestamps: true });

module.exports = mongoose.models.Competition || mongoose.model('Competition', CompetitionSchema);