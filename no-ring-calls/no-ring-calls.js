// @description Stops calls you start from ringing the other people in a DM or group chat
// @version 1.0.0
// @author averymeow
// @permissions discord
// @platform android

const settings = phoenix.settings.define({
  notify: {
    type: "switch",
    title: "Show a notice",
    description: "Show a short message when a ring is blocked",
    default: true,
  },
});

// Starting a call in a DM or group chat sends POST /channels/<id>/call/ring,
// which is what makes everyone else's client ring. Dropping the request keeps
// the call working for you, it just never rings the other participants.
phoenix.discord.onRequest(
  { method: "POST", pathIncludes: "/call/ring" },
  (req) => {
    phoenix.log.debug("Blocked call ring:", req.path);
    if (settings.notify) phoenix.ui.toast("Ring blocked");
    return false;
  }
);
