const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const LeaderEntrySchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: false },
  name: { type: String },
  email: { type: String },
  score: { type: Number, default: 0 },
  wins: { type: Number, default: 0 },
  lastSeen: { type: Date, default: Date.now }
});

module.exports = mongoose.model('LeaderEntry', LeaderEntrySchema);