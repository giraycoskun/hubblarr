import webpush from 'web-push';
import type { Config } from './config';
import type { Store } from './store';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  badge?: number;
}

const PUBLIC_KEY_SETTING = 'vapid_public_key';
const PRIVATE_KEY_SETTING = 'vapid_private_key';
const PRIVATE_KEY_AAD = 'vapid:private';

export class PushService {
  private readonly keys: VapidKeys;
  private readonly subject: string;

  constructor(
    private readonly store: Store,
    config: Config
  ) {
    const storedPublic = this.store.getSetting(PUBLIC_KEY_SETTING);
    const storedPrivate = this.store.getSetting(PRIVATE_KEY_SETTING);
    if (storedPublic && storedPrivate) {
      this.keys = {
        publicKey: storedPublic,
        privateKey: this.store.box.decrypt(storedPrivate, PRIVATE_KEY_AAD)
      };
    } else {
      const generated = webpush.generateVAPIDKeys();
      this.keys = generated;
      this.store.setSetting(PUBLIC_KEY_SETTING, generated.publicKey);
      this.store.setSetting(PRIVATE_KEY_SETTING, this.store.box.encrypt(generated.privateKey, PRIVATE_KEY_AAD));
    }
    this.subject =
      process.env.HUBBLARR_VAPID_SUBJECT ?? process.env.DASHARR_VAPID_SUBJECT ?? 'mailto:admin@hubblarr.local';
    void config;
  }

  get publicKey(): string {
    return this.keys.publicKey;
  }

  async sendToUser(userId: string, payload: PushPayload): Promise<{ sent: number; failed: number }> {
    const subscriptions = this.store.listPushSubscriptions(userId);
    let sent = 0;
    let failed = 0;
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth }
            },
            JSON.stringify(payload),
            {
              vapidDetails: {
                subject: this.subject,
                publicKey: this.keys.publicKey,
                privateKey: this.keys.privateKey
              },
              TTL: 300
            }
          );
          this.store.touchPushSubscription(subscription.endpoint);
          sent += 1;
        } catch (error) {
          failed += 1;
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            this.store.deletePushSubscription(subscription.user_id, subscription.endpoint);
          }
        }
      })
    );
    return { sent, failed };
  }
}
