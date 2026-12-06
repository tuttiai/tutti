/** Maximum weighted length the platform accepts for a standard post. */
export const MAX_WEIGHTED_LENGTH = 280;

/**
 * Upper bound on raw input characters accepted by tool schemas. A URL counts
 * as a fixed 23 however long it is, so the raw length of a valid post can
 * exceed 280; this bound only stops absurd payloads.
 */
export const MAX_RAW_TEXT_LENGTH = 4000;

const URL_WEIGHT = 23;
const URL_PATTERN = /https?:\/\/[^\s]+/gi;
const TRAILING_PUNCTUATION = /[.,!?;:)\]}'"]+$/;

function isRegionalIndicator(cp: number): boolean {
  return cp >= 0x1f1e6 && cp <= 0x1f1ff;
}

function isModifier(cp: number): boolean {
  return cp === 0xfe0f || (cp >= 0x1f3fb && cp <= 0x1f3ff);
}

/** Latin, general punctuation and similar ranges weigh 1; everything else weighs 2. */
function baseWeight(cp: number): number {
  const light =
    cp <= 0x10ff ||
    (cp >= 0x2000 && cp <= 0x200d) ||
    (cp >= 0x2010 && cp <= 0x201f) ||
    (cp >= 0x2032 && cp <= 0x2037);
  return light ? 1 : 2;
}

function weighCodePoints(text: string): number {
  let total = 0;
  let joined = false;
  let pendingFlag = false;
  for (const char of text.normalize("NFC")) {
    const cp = char.codePointAt(0) ?? 0;
    if (cp === 0x200d) {
      joined = true;
      continue;
    }
    if (joined || isModifier(cp)) {
      joined = false;
      continue;
    }
    if (isRegionalIndicator(cp)) {
      if (pendingFlag) {
        pendingFlag = false;
        continue;
      }
      pendingFlag = true;
    } else {
      pendingFlag = false;
    }
    total += baseWeight(cp);
  }
  return total;
}

/**
 * Length of `text` as the platform counts it: each URL is a fixed 23, emoji
 * and CJK characters weigh 2, and an emoji joined by ZWJ or a modifier
 * counts once. This approximates the platform's twitter-text rules; bare
 * domains without a scheme are not detected as links.
 */
export function weightedLength(text: string): number {
  let urls = 0;
  const rest = text.replace(URL_PATTERN, (match) => {
    urls += 1;
    return TRAILING_PUNCTUATION.exec(match)?.[0] ?? "";
  });
  return urls * URL_WEIGHT + weighCodePoints(rest);
}

/**
 * Check a post body against the platform limit. Returns a descriptive error
 * message, or `null` when the text fits.
 */
export function lengthProblem(text: string, label = "Tweet"): string | null {
  const weight = weightedLength(text);
  if (weight <= MAX_WEIGHTED_LENGTH) return null;
  return `${label} is too long: it counts as ${weight} against the platform limit of ${MAX_WEIGHTED_LENGTH} (URLs count as ${URL_WEIGHT}, emoji and CJK characters as 2 each). Shorten it by ${weight - MAX_WEIGHTED_LENGTH} and retry.`;
}
