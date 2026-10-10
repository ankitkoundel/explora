// Backend/models/PushTicket.js
// Expo's receipt id for one message to one phone, kept until the receipt is
// checked (~15 min after sending): it tells whether Google accepted delivery
// and whether the phone's token has died. Deleted once checked.
const mongoose = require("mongoose");

const PushTicketSchema = new mongoose.Schema({
  ticketId: { type: String, required: true },
  token: { type: String, required: true },
  notification: { type: mongoose.Schema.Types.ObjectId, ref: "PushNotification", required: true },
  createdAt: { type: Date, default: Date.now },
});

PushTicketSchema.index({ createdAt: 1 });

module.exports = mongoose.models.PushTicket || mongoose.model("PushTicket", PushTicketSchema);
