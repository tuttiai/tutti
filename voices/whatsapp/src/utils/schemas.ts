/**
 * E.164 digits without the leading plus: a non-zero country code, 8 to 15
 * digits in all (E.164 allows at most 15).
 */
export const E164_DIGITS = /^[1-9]\d{7,14}$/;

/** Message shown when a recipient fails {@link E164_DIGITS}. */
export const E164_MESSAGE =
  "Recipient must be a phone number in E.164 form WITHOUT a leading + (8 to 15 digits, e.g. '14155552671').";
