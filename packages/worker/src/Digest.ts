const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** The SHA-256 of `text`, in 64 hexadecimal digits. */
export const sha256 = async (text: string): Promise<string> =>
  hexOf(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));

/** 256 random bits, in hexadecimal digits. */
export const randomSecret = (): string => hexOf(crypto.getRandomValues(new Uint8Array(32)));
