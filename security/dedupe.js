function createDedupeSet(ttlMs = 10 * 60 * 1000) {
  const seen = new Map();

  function prune(now) {
    for (const [key, expiresAt] of seen) {
      if (expiresAt <= now) {
        seen.delete(key);
      }
    }
  }

  return {
    isDuplicate(messageId) {
      if (!messageId) return false;
      const now = Date.now();
      prune(now);

      if (seen.has(messageId)) {
        return true;
      }

      seen.set(messageId, now + ttlMs);
      return false;
    },
    size() {
      prune(Date.now());
      return seen.size;
    },
  };
}

module.exports = { createDedupeSet };
