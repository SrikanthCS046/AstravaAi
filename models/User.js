// models/User.js
const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: { type: String, default: "Student" },
  createdAt: { type: Date, default: Date.now },

  weeklyTargetDays: { type: Number, default: 5 },
  minMinutesPerDay: { type: Number, default: 25 },

  // optional bookkeeping
  graceLeft: { type: Number, default: 0 }
});

module.exports = mongoose.model('User', UserSchema);