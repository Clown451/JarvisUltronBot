// tools/agentTools.js
const { executeWithPolicy } = require("./toolPolicy");

// Simple in-memory note store (swap for SQLite/Postgres later)
const notes = new Map();

// 1. Gemini Function Declarations (schema)
const functionDeclarations = [
  {
    name: "get_weather",
    description: "Gets current live weather for a given city name.",
    parameters: {
      type: "object",
      properties: {
        city: { type: "string", description: "City name, e.g., Lagos or London" },
      },
      required: ["city"],
    },
  },
  {
    name: "get_exchange_rate",
    description: "Converts an amount from one currency to another using live rates.",
    parameters: {
      type: "object",
      properties: {
        amount: { type: "number", description: "Amount to convert" },
        from: { type: "string", description: "3-letter currency code, e.g., USD" },
        to: { type: "string", description: "3-letter currency code, e.g., EUR" },
      },
      required: ["amount", "from", "to"],
    },
  },
  {
    name: "save_note",
    description: "Saves a short titled note or reminder for the user.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short note title" },
        content: { type: "string", description: "Note body text" },
      },
      required: ["title", "content"],
    },
  },
  {
    name: "delete_note",
    description: "Deletes a saved note by its title. High-impact action.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Exact note title to delete" },
      },
      required: ["title"],
    },
  },
  {
    name: "check_server_health",
    description: "Checks bot uptime and memory usage.",
    parameters: { type: "object", properties: {} },
  },
];

// 2. Actual Tool Implementations
const toolHandlers = {
  async get_weather({ city }) {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`
    );
    const geo = await geoRes.json();
    const loc = geo?.results?.[0];
    if (!loc) return { error: `City not found: ${city}` };

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,weather_code`
    );
    const wx = await wxRes.json();
    return {
      city: loc.name,
      country: loc.country,
      temperature_c: wx?.current?.temperature_2m,
      weather_code: wx?.current?.weather_code,
    };
  },

  async get_exchange_rate({ amount, from, to }) {
    const res = await fetch(
      `https://api.frankfurter.app/latest?amount=${Number(amount)}&from=${from.toUpperCase()}&to=${to.toUpperCase()}`
    );
    if (!res.ok) return { error: "Currency conversion failed." };
    return res.json();
  },

  async save_note({ title, content }) {
    notes.set(title.toLowerCase(), { title, content, savedAt: new Date().toISOString() });
    return { saved: true, title };
  },

  async delete_note({ title }) {
    const deleted = notes.delete(title.toLowerCase());
    return { deleted, title };
  },

  async check_server_health() {
    const mem = process.memoryUsage();
    return {
      uptime_seconds: Math.round(process.uptime()),
      rss_mb: Math.round(mem.rss / 1024 / 1024),
    };
  },
};

// 3. Policy-gated executor
async function runToolCall({ persona, name, args, confirmed = false }) {
  const handler = toolHandlers[name];
  if (!handler) {
    return { status: "error", message: `Unknown tool: ${name}` };
  }
  return executeWithPolicy({ persona, toolName: name, args, handler, confirmed });
}

module.exports = { functionDeclarations, runToolCall };
