import Groq from "groq-sdk";

declare global {
  // eslint-disable-next-line no-var
  var groqClient: Groq | undefined;
}

const groq =
  globalThis.groqClient ??
  new Groq({
    apiKey: process.env.GROQ_API_KEY,
    // Reintentos con backoff exponencial ante errores transitorios
    // (timeouts, 429, 5xx). El SDK aplica el backoff automáticamente.
    maxRetries: 2,
    timeout: 45_000,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.groqClient = groq;
}

// llama3-70b-8192 was decommissioned — using current recommended replacement
export const GROQ_MODEL = "llama-3.3-70b-versatile";

export default groq;
