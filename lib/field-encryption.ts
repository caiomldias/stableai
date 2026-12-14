import { getServerEnv } from "@/lib/server-env";

const PREFIX = "enc:v1:";
const boletoContext = "StableAI:boleto-line:v1";

async function key() {
  const encoded = getServerEnv("BOLETO_ENCRYPTION_KEY");
  const bytes = encoded ? Buffer.from(encoded, "base64") : Buffer.alloc(0);
  if (bytes.length !== 32) throw new Error("Chave de criptografia financeira não configurada.");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSensitiveText(value: string, context = boletoContext) {
  const additionalData = new TextEncoder().encode(context);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, await key(), new TextEncoder().encode(value));
  return `${PREFIX}${Buffer.from(iv).toString("base64url")}:${Buffer.from(encrypted).toString("base64url")}`;
}

export async function decryptSensitiveText(value: string, context = boletoContext) {
  if (!value.startsWith(PREFIX) && context === boletoContext) return value;
  if (!/^enc:v1:[\w-]{16}:[\w-]+$/.test(value)) throw new Error("Conteúdo cifrado inválido.");
  const additionalData = new TextEncoder().encode(context);
  const [iv, encrypted] = value.slice(PREFIX.length).split(":");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(iv, "base64url"), additionalData }, await key(), Buffer.from(encrypted, "base64url"));
  return new TextDecoder().decode(plain);
}
