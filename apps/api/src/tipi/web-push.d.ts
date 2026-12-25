// Tipi minimi per web-push 4 (il pacchetto non li include): solo ciò che usiamo.
declare module 'web-push' {
  export interface PushSubscription { endpoint: string; keys: { p256dh: string; auth: string } }
  export interface VapidDetails { subject: string; publicKey: string; privateKey: string }
  export interface RequestOptions { vapidDetails?: VapidDetails; TTL?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; timeout?: number }
  export class WebPushError extends Error { statusCode: number; endpoint: string }
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export function sendNotification(sub: PushSubscription, payload: string, opz?: RequestOptions): Promise<{ statusCode: number }>;
}
