export function logPrivacySafeFailure(event: string): void {
  console.error(JSON.stringify({ event }));
}
