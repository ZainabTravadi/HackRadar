/** Escape literal characters in a PostgreSQL LIKE pattern using backslash. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
