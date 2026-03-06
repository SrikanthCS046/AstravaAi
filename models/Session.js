// models/Session.js
const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema({
  role: {
  type: String,
  enum: ['user', 'assistant'],
  required: true
},
  content: { type: String, required: true },
  createdAt: { type: Date, default: () => new Date() }
}, { _id: false });

const SessionSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  style: { type: String, enum: ['visual','auditory','readwrite','kinesthetic','gamified'], default: 'readwrite' },
  messages: { type: [MessageSchema], default: [] }
}, {
  timestamps: true
});

module.exports = mongoose.model('Session', SessionSchema);