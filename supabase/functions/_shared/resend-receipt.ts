export async function requireResendReceipt(response: Response): Promise<string> {
  if (!response.ok) throw new Error(`Resend returned ${response.status}`);
  const result = await response.json().catch(() => null);
  if (!result || typeof result.id !== "string" || !result.id.trim()) {
    throw new Error("Resend returned no message id");
  }
  return result.id;
}

export function resendFailureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  const status = /^Resend returned ([4-5][0-9]{2})$/.exec(message)?.[1];
  if (status) return `resend_http_${status}`;
  if (message === 'Resend returned no message id') return 'resend_missing_id';
  return 'resend_network_error';
}
