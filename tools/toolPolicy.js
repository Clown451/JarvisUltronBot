// tools/toolPolicy.js

const POLICY = {
  jarvis: {
    // Read-only tools
    get_weather: "ALLOW",
    get_exchange_rate: "ALLOW",
    calculate: "ALLOW",
    check_server_health: "ALLOW",
    // Low-risk / state-changing tools
    save_note: "ALLOW",
    // High-impact tools (always ask you first)
    send_external_alert: "CONFIRM",
    delete_note: "CONFIRM",
  },
  ultron: {
    // Read-only tools
    get_weather: "ALLOW",
    get_exchange_rate: "ALLOW",
    calculate: "ALLOW",
    check_server_health: "ALLOW",
    // Writes & high-impact tools are simulated or blocked in Ultron mode
    save_note: "DRY_RUN",
    send_external_alert: "DRY_RUN",
    delete_note: "BLOCK",
  },
};

function getToolDecision(persona = "jarvis", toolName = "") {
  const key = String(persona || "jarvis").toLowerCase().trim();
  const personaRules = POLICY[key] || POLICY.jarvis;
  return personaRules[toolName] || "BLOCK";
}

async function executeWithPolicy({ persona, toolName, args, handler, confirmed = false }) {
  const decision = getToolDecision(persona, toolName);

  if (decision === "BLOCK") {
    return {
      status: "blocked",
      persona,
      tool: toolName,
      message: `Policy blocked '${toolName}' in ${persona} mode.`,
    };
  }

  if (decision === "DRY_RUN") {
    return {
      status: "dry_run",
      persona,
      tool: toolName,
      wouldExecuteWith: args,
      message: `[DRY RUN] ${persona} mode cannot execute '${toolName}'. Switch to /jarvis to run it.`,
    };
  }

  if (decision === "CONFIRM" && !confirmed) {
    return {
      status: "needs_confirmation",
      persona,
      tool: toolName,
      args,
      message: `Confirmation required before running '${toolName}' with args: ${JSON.stringify(args)}`,
    };
  }

  const result = await handler(args || {});
  return { status: "executed", persona, tool: toolName, result };
}

module.exports = { POLICY, getToolDecision, executeWithPolicy };
