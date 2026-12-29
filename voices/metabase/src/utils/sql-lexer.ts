/**
 * A SQL lexer just good enough for the read-only guard, and deliberately pessimistic.
 *
 * Metabase passes native SQL to many databases, and they disagree on where a comment or a quoted
 * string ends. Text the guard takes for a comment or a string is never checked, so a database
 * ending one at a different place from this lexer can hide a statement from the check. Ending
 * one earlier is as dangerous as ending it later: the text after an early end can open a quote
 * that swallows the code the database runs. Every construct where dialects disagree is therefore
 * refused rather than guessed: a backslash inside quotes, dollar quoting, a `/*` inside a block
 * comment (Postgres and SQL Server nest them, MySQL does not), `#` and `//` (comments in MySQL,
 * BigQuery and Snowflake), `--` with anything but an ASCII space after it, a lone carriage return
 * inside a `--` comment, MySQL's executable `/*! ... *\/` comments and optimiser hints, Unicode
 * escapes (`U&"..."`), Oracle's `q'...'` quoting, JDBC `{...}` escapes, and a comment or a quoted
 * `]` inside brackets, which SQL Server reads as part of a bracketed name.
 */

/** One token, as far as the guard needs to tell them apart. */
export type SqlToken =
  /** A bare word: a keyword, or an unquoted name. */
  | { readonly kind: "word"; readonly text: string }
  /** A name in double quotes or backticks, unquoted. A quoted name is never a keyword. */
  | { readonly kind: "quoted"; readonly text: string }
  /** A '...' literal. Its content is data and is not inspected. */
  | { readonly kind: "string" }
  /** A `;`. */
  | { readonly kind: "end" }
  /** Any other single character: a digit, an operator, a parenthesis, a dot. */
  | { readonly kind: "other"; readonly text: string };

/** The tokens of a SQL text, or why it was refused. */
export type LexResult = { readonly ok: true; readonly tokens: readonly SqlToken[] } | { readonly ok: false; readonly reason: string };

class LexRefusal extends Error {}

const WORD = /[\p{L}_][\p{L}\p{N}_]*/uy;
const SPACE = /\s/u;
/** What may follow `--`: MySQL reads `--` as a comment only before ASCII whitespace. */
const AFTER_DASHES: ReadonlySet<string> = new Set(["", " ", "\t", "\n", "\r"]);
/** Pairs of characters refused outside quotes, with the reason. */
const REFUSED_PAIRS: ReadonlyMap<string, string> = new Map([
  ["//", "// is refused, because Snowflake reads it as the start of a comment."],
  [":=", ":= is refused, because MySQL assigns a variable with it."],
  ["&'", "U&'...' is refused, because a Unicode escape can spell a refused name."],
  ['&"', 'U&"..." is refused, because a Unicode escape can spell a refused name.'],
]);
/** Single characters refused outside quotes, with the reason. */
const REFUSED_CHARS: ReadonlyMap<string, string> = new Map([
  ["$", "a $ outside quotes is refused, because dollar quoting and $1 parameters can hide text from this check. Use '...' for strings."],
  ["#", "a # is refused, because MySQL and BigQuery read it as the start of a comment. For a jsonb path, use -> and ->> instead of #> and #>>."],
  ["{", "{ and } are refused outside quotes, because JDBC escapes and Metabase's {{tags}} rewrite the text after this check."],
  ["}", "{ and } are refused outside quotes, because JDBC escapes and Metabase's {{tags}} rewrite the text after this check."],
]);

class Lexer {
  private pos = 0;
  private brackets = 0;
  readonly tokens: SqlToken[] = [];

  constructor(private readonly sql: string) {}

  run(): void {
    while (this.pos < this.sql.length) this.step();
  }

  private step(): void {
    const c = this.sql.charAt(this.pos);
    const pair = this.sql.slice(this.pos, this.pos + 2);
    const refused = REFUSED_PAIRS.get(pair) ?? REFUSED_CHARS.get(c);
    if (refused !== undefined) throw new LexRefusal(refused);
    if (this.brackets > 0 && (pair === "--" || pair === "/*")) {
      throw new LexRefusal("a comment inside [ ] is refused, because SQL Server reads it as part of a bracketed name.");
    }
    if (SPACE.test(c)) this.pos += 1;
    else if (pair === "--") this.lineComment();
    else if (pair === "/*") this.blockComment();
    else if (c === "'" || c === '"' || c === "`") this.quoted(c);
    else if (c === ";") this.push({ kind: "end" }, 1);
    else if (!this.word()) this.punctuation(c);
  }

  private push(token: SqlToken, length: number): void {
    this.tokens.push(token);
    this.pos += length;
  }

  private lineComment(): void {
    if (!AFTER_DASHES.has(this.sql.charAt(this.pos + 2))) {
      throw new LexRefusal("a -- comment must have a plain space after it, because some databases read --x as two minus signs.");
    }
    const newline = this.sql.indexOf("\n", this.pos);
    const ret = this.sql.indexOf("\r", this.pos);
    // Postgres ends the comment at a lone \r and MySQL does not, so neither reading may be guessed.
    if (ret !== -1 && (newline === -1 || ret < newline) && this.sql.charAt(ret + 1) !== "\n") {
      throw new LexRefusal("a lone carriage return inside a -- comment is refused, because databases disagree on whether it ends the comment. End the line with a newline.");
    }
    this.pos = newline === -1 ? this.sql.length : newline + 1;
  }

  private blockComment(): void {
    const opener = this.sql.slice(this.pos + 2, this.pos + 4);
    if (opener.startsWith("!") || opener === "M!" || opener.startsWith("+")) {
      throw new LexRefusal("an executable /*! ... */ comment or a /*+ ... */ hint is refused, because MySQL and MariaDB act on what is inside it.");
    }
    const end = this.sql.indexOf("*/", this.pos + 2);
    if (end === -1) throw new LexRefusal("a /* comment is never closed. Close it with */.");
    const inner = this.sql.indexOf("/*", this.pos + 2);
    if (inner !== -1 && inner < end) {
      throw new LexRefusal("a /* inside a /* comment is refused, because Postgres and SQL Server nest comments and MySQL does not.");
    }
    this.pos = end + 2;
  }

  private quoted(quote: string): void {
    let at = this.pos + 1;
    let text = "";
    for (;;) {
      const close = this.sql.indexOf(quote, at);
      if (close === -1) throw new LexRefusal(`a ${quote} is never closed. Close it, or remove it.`);
      text += this.sql.slice(at, close);
      if (this.sql.charAt(close + 1) !== quote) {
        this.pos = close + 1;
        break;
      }
      // A doubled quote is the quote itself, in every dialect.
      text += quote;
      at = close + 2;
    }
    this.checkQuoted(text);
    this.tokens.push(quote === "'" ? { kind: "string" } : { kind: "quoted", text });
  }

  private checkQuoted(text: string): void {
    if (text.includes("\\")) {
      throw new LexRefusal("a backslash inside quotes is refused, because databases disagree on whether it escapes the quote, which can hide text from this check.");
    }
    if (this.brackets > 0 && text.includes("]")) {
      throw new LexRefusal("a ] inside quotes within [ ] is refused, because SQL Server ends a bracketed name there.");
    }
  }

  private word(): boolean {
    WORD.lastIndex = this.pos;
    const match = WORD.exec(this.sql);
    if (match === null) return false;
    const text = match[0];
    if (this.sql.charAt(this.pos + text.length) === "'" && /^n?q$/iu.test(text)) {
      throw new LexRefusal("Oracle's q'...' quoting is refused, because it lets a ' sit inside a string.");
    }
    this.push({ kind: "word", text }, text.length);
    return true;
  }

  private punctuation(c: string): void {
    if (c === "[") this.brackets += 1;
    if (c === "]") this.brackets = Math.max(0, this.brackets - 1);
    this.push({ kind: "other", text: c }, 1);
  }
}

/**
 * Split a SQL text into the tokens the read-only guard checks.
 *
 * @param sql - The text as the model wrote it.
 * @returns The tokens, comments and whitespace dropped, or why the text was refused.
 *
 * @example
 * lexSql("SELECT 1 -- note"); // { ok: true, tokens: [word SELECT, other 1] }
 */
export function lexSql(sql: string): LexResult {
  const lexer = new Lexer(sql);
  try {
    lexer.run();
    return { ok: true, tokens: lexer.tokens };
  } catch (error) {
    return { ok: false, reason: error instanceof LexRefusal ? error.message : "the SQL could not be read." };
  }
}
