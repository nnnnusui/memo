/**
 * Generates a UUID version 7: a 48-bit Unix timestamp in milliseconds followed by random bits, so IDs sort by
 * creation time. Uses only Web Crypto, which Node.js and Cloudflare Workers both provide.
 * @example
 *   uuidv7(); // "019b0c3e-6f2a-7c41-9d3e-2b7f0a1c5e88"
 */
export const uuidv7 = (now: number = Date.now()): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let time = now;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
