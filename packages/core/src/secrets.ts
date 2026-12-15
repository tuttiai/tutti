export class SecretsManager {
  private static redactPatterns = [
    /sk-ant-[a-zA-Z0-9-_]{20,}/g, // Anthropic keys
    /sk-(?:proj|svcacct|admin)-[a-zA-Z0-9_-]{20,}/g, // OpenAI project, service-account and admin keys
    /sk-or-[a-zA-Z0-9]+-[a-zA-Z0-9_-]{20,}/g, // OpenRouter keys
    /sk-[a-zA-Z0-9]{20,}/g, // OpenAI keys
    /gh[pousr]_[a-zA-Z0-9]{36,}/g, // GitHub personal, OAuth, user, server and refresh tokens
    // Stateless installation tokens are ghs_APPID_JWT (about 520 characters) with underscores, dashes and dots. No \b: redactObject scans JSON text, where a newline is the two characters \n and the letter n would hide the prefix.
    /ghs_[0-9]{1,20}_[a-zA-Z0-9_.-]{30,}(?<!\.)/g, // numeric app id: the digits keep snake_case words out
    /ghs_(?=[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-])[a-zA-Z0-9_.-]{36,}(?<!\.)/g, // any app id, as long as the JWT dots are there
    /github_pat_[a-zA-Z0-9_]{22,}/g, // GitHub fine-grained personal access tokens
    /\b(?:sk|rk)_(?:live|test)_[a-zA-Z0-9]{16,}/g, // Stripe secret and restricted keys
    /xox[abprs]-[a-zA-Z0-9-]{10,}/g, // Slack bot, user, app, legacy and session tokens
    /xapp-[a-zA-Z0-9-]{10,}/g, // Slack app-level tokens
    // Bounded by digit and token-character lookarounds, not \b: in a Bot API URL the token follows "bot", and it may end in "-".
    /(?<![0-9])[0-9]{8,10}:[a-zA-Z0-9_-]{35}(?![a-zA-Z0-9_-])/g, // Telegram bot tokens
    /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, // AWS access key ids
    /AIza[a-zA-Z0-9-_]{35}/g, // Google API keys
    /\beyJ[a-zA-Z0-9_-]{8,}\.eyJ[a-zA-Z0-9_-]{8,}\.[a-zA-Z0-9_-]*/g, // JSON Web Tokens, signed or unsigned
    // The body is base64 (or its JSON-escaped newlines), which never holds a dash, so the scan stops at the next header and stays linear.
    /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----[a-zA-Z0-9+/=\s\\]{0,16384}-----END [A-Z ]{0,20}PRIVATE KEY-----/g, // PEM private keys
    /glpat-[a-zA-Z0-9_-]{20,}/g, // GitLab personal access tokens
    /\bnpm_[a-zA-Z0-9]{36}\b/g, // npm access tokens
    /\bSG\.[a-zA-Z0-9_-]{22}\.[a-zA-Z0-9_-]{43}\b/g, // SendGrid API keys
    /\bwhsec_[a-zA-Z0-9]{24,}/g, // Stripe webhook signing secrets
    /\bshp(?:at|ca|pa|ss)_[a-fA-F0-9]{32}\b/g, // Shopify access tokens
    /https:\/\/hooks\.slack\.com\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[a-zA-Z0-9]+/g, // Slack incoming webhook URLs
    /(?<=:\/\/[^\s:@/]{1,128}:)[^\s@/]{1,256}(?=@)/g, // Password in URL credentials, scheme and user kept
    /Bearer [a-zA-Z0-9\-._~+/]{20,}=*/gi, // Bearer tokens, any case, incl. base64 characters
  ];

  static redact(text: string): string {
    let result = text;
    for (const pattern of this.redactPatterns) {
      result = result.replace(pattern, "[REDACTED]");
    }
    return result;
  }

  static redactObject(obj: unknown): unknown {
    const str = JSON.stringify(obj);
    const redacted = this.redact(str);
    return JSON.parse(redacted) as unknown;
  }

  static require(key: string): string {
    const env = new Map(Object.entries(process.env));
    const val = env.get(key);
    if (!val)
      throw new Error(
        "Missing required env var: " +
          key +
          "\n" +
          "Add it to your .env file: " +
          key +
          "=your_value_here",
      );
    return val;
  }

  static optional(key: string, fallback?: string): string | undefined {
    const env = new Map(Object.entries(process.env));
    return env.get(key) ?? fallback;
  }
}
