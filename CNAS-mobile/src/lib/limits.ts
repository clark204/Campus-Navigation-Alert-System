// Field limits the website checks too, so the app stops at the same length and shows the same counter ("12/50").

/** Each part of a person's name (first, middle, last): CNAS-web User::NAME_MAX. */
export const NAME_MAX = 50;

/** "12/50": the counter shown under a limited field. */
export const counter = (value: string | null | undefined, max: number) => `${(value ?? '').length}/${max}`;
