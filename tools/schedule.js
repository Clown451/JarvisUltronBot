async function getDailyBriefing({ timeZone = "Africa/Lagos" } = {}) {
  const now = new Date();
  const formattedDate = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  return {
    date: formattedDate,
    timeZone,
    readOnly: true,
    events: [],
    notes: [
      "Read-only schedule stub active. Connect Google Calendar or a local JSON/DB reader when ready.",
    ],
  };
}

module.exports = { getDailyBriefing };
