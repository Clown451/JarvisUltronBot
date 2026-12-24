const SHORTENER_HOSTS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "cutt.ly",
  "rb.gy",
]);

async function checkLinkSafety(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return {
      url: rawUrl ?? "",
      host: "",
      verdict: "suspicious",
      reasons: ["Empty or non-string URL"],
    };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      url: rawUrl,
      host: "",
      verdict: "suspicious",
      reasons: ["Invalid or malformed URL"],
    };
  }

  const reasons = [];
  const host = parsed.hostname.toLowerCase();

  if (!["http:", "https:"].includes(parsed.protocol)) {
    reasons.push(`Non-web protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    reasons.push("Embedded credentials in URL");
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    reasons.push("IP-literal host instead of domain");
  }
  if (host.includes("xn--")) {
    reasons.push("Punycode/IDN domain (possible homograph spoofing)");
  }
  if (host.split(".").length >= 5) {
    reasons.push("Excessive subdomains");
  }
  if (SHORTENER_HOSTS.has(host)) {
    reasons.push("URL shortener (destination requires expansion/check)");
  }
  if (rawUrl.length > 2048) {
    reasons.push("Unusually long URL");
  }

  return {
    url: rawUrl,
    host,
    protocol: parsed.protocol,
    verdict: reasons.length ? "suspicious" : "clean_heuristics_only",
    reasons,
  };
}

module.exports = { checkLinkSafety };
