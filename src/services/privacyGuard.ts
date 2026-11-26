export interface PrivacyScrubResult {
  sanitized: string;
  redactedCount: number;
  summary: string[];
}

export function redactSensitiveDataLocally(input: string): PrivacyScrubResult {
  let sanitized = input;
  const summary: string[] = [];
  let total = 0;

  const replaceAndTrack = (
    regex: RegExp,
    replacement: string,
    label: string,
  ) => {
    let count = 0;
    sanitized = sanitized.replace(regex, () => {
      count += 1;
      return replacement;
    });
    if (count > 0) {
      total += count;
      summary.push(`${count} ${label}${count > 1 ? "s" : ""}`);
    }
  };

  // API keys & bearer tokens
  replaceAndTrack(
    /\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,}|ghp_[0-9A-Za-z]{20,})\b/g,
    "[REDACTED_API_KEY]",
    "API key",
  );
  replaceAndTrack(
    /\bBearer\s+[A-Za-z0-9._-]{12,}/gi,
    "Bearer [REDACTED_TOKEN]",
    "bearer token",
  );

  // Email addresses
  replaceAndTrack(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    "[REDACTED_EMAIL]",
    "email",
  );

  // Phone numbers (US/intl formats)
  replaceAndTrack(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
    "[REDACTED_PHONE]",
    "phone number",
  );

  // SSN-like numbers
  replaceAndTrack(
    /\b\d{3}-\d{2}-\d{4}\b/g,
    "[REDACTED_ID]",
    "government ID",
  );

  return {
    sanitized,
    redactedCount: total,
    summary,
  };
}
