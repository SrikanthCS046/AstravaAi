// models/FocusSession.js
const mongoose = require('mongoose');

const FocusSessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  start: Date,
  end: Date,
  minutes: Number,
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('FocusSession', FocusSessionSchema);