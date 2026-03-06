const mongoose = require('mongoose');
const { Schema } = mongoose;

// ── ADD THESE TWO SCHEMAS before LearningPathSchema ──────────────────────────

const LessonSchema = new Schema({
  lessonId:  { type: String, required: true },
  title:     { type: String, required: true },
  content:   { type: String, default: '' },   // generated markdown, cached
  suggestedQuestions: [{ type: String }],     // AI instructor hints
  done:      { type: Boolean, default: false },
  doneAt:    { type: Date,    default: null  }
}, { _id: false });

const ModuleSchema = new Schema({
  moduleId: { type: String, required: true },
  title:    { type: String, required: true },
  lessons:  [LessonSchema]
}, { _id: false });

// ── INSIDE LearningPathSchema add these 3 new fields ──────────────────────────
// (add them alongside the existing fields like `topic`, `level`, etc.)

const LearningPathSchema = new Schema({
  modules:     [ModuleSchema],
  format:      { type: String, enum: ['course', 'guide', 'roadmap'], default: 'course' },
  courseTitle: { type: String, default: '' }
});

module.exports = mongoose.model('LearningPath', LearningPathSchema);