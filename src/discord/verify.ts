import nacl from "tweetnacl";

const MAX_SIGNATURE_AGE_SECONDS = 5 * 60;

function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) return new Uint8Array();
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

export function verifyDiscordRequest(
  body: string,
  signature: string | null,
  timestamp: string | null,
  publicKey: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): boolean {
  if (!signature || !timestamp || !publicKey) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds)) return false;
  if (Math.abs(nowSeconds - timestampSeconds) > MAX_SIGNATURE_AGE_SECONDS) return false;
  const message = utf8(`${timestamp}${body}`);
  const signatureBytes = hexToBytes(signature);
  const publicKeyBytes = hexToBytes(publicKey);
  if (signatureBytes.length !== 64 || publicKeyBytes.length !== 32) return false;
  return nacl.sign.detached.verify(message, signatureBytes, publicKeyBytes);
}
