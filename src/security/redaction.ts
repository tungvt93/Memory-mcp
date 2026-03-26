export type RedactionDecision =
  | { action: "allow"; content: string }
  | { action: "redact"; content: string; redacted_fields: string[] }
  | { action: "reject"; reason: string };

const SECRET_PATTERNS: Array<{ name: string; re: RegExp; redact: boolean }> = [
  // Common API key / token shapes (heuristic, local-first)
  { name: "openai_api_key", re: /\bsk-[A-Za-z0-9]{20,}\b/g, redact: false },
  { name: "github_pat", re: /\bghp_[A-Za-z0-9]{20,}\b/g, redact: false },
  { name: "jwt", re: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+\.[A-Za-z0-9._-]+\b/g, redact: true },
  // Private keys
  { name: "private_key_block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, redact: false },
  // Password-ish assignments (redact)
  {
    name: "password_assignment",
    re: /\b(password|passwd|pwd)\s*[:=]\s*([^\s"']+|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')/gi,
    redact: true
  },
  // Cookies / session secrets (reject by default)
  { name: "cookie_header", re: /\bCookie:\s*[^\n]+\b/gi, redact: false },
  { name: "session_secret", re: /\b(session_secret|sessionsecret)\s*[:=]\s*([^\s"']+|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')/gi, redact: false }
];

/**
 * Deterministic policy:
 * - If strong secrets detected (API keys, PAT, private key blocks, cookie header, session secret) -> reject
 * - If weak secrets detected (JWT, password assignments) -> redact
 * - Otherwise -> allow
 */
export function redactOrReject(input: string): RedactionDecision {
  if (!input) return { action: "allow", content: input };

  const found: string[] = [];
  let content = input;
  let shouldReject = false;

  for (const { name, re, redact } of SECRET_PATTERNS) {
    if (!re.test(content)) continue;
    found.push(name);

    if (redact) {
      // Replace matches with placeholder, keep deterministic
      content = content.replace(re, (m) => {
        // Keep key name if present to preserve semantics (e.g. password=***)
        if (/password|passwd|pwd/i.test(m)) {
          return m.replace(/[:=]\s*(.*)$/i, ": ***REDACTED***");
        }
        return "***REDACTED***";
      });
    } else {
      shouldReject = true;
    }
  }

  if (shouldReject) {
    return { action: "reject", reason: `Sensitive data detected: ${found.join(", ")}` };
  }

  const redacted = found.filter((n) =>
    ["jwt", "password_assignment"].includes(n)
  );

  if (redacted.length > 0 && content !== input) {
    return { action: "redact", content, redacted_fields: redacted };
  }

  return { action: "allow", content: input };
}

