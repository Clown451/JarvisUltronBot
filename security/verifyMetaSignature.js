const crypto = require("crypto");

function verifyMetaSignature(rawBodyBuffer, signatureHeader, appSecret) {
  if (!Buffer.isBuffer(rawBodyBuffer) || !signatureHeader || !appSecret) {
    return false;
  }
  const expectedHex = crypto
    .createHmac("sha256", appSecret)
    .update(rawBodyBuffer)
    .digest("hex");
  const expected = Buffer.from(`sha256=${expectedHex}`, "utf8");
  const actual = Buffer.from(signatureHeader, "utf8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

module.exports = { verifyMetaSignature };
