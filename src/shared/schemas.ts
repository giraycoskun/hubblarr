import { z } from 'zod';
import { SERVICE_META } from './types';
import { SERIES_MONITORS } from './monitor';

export const serviceTypeSchema = z.enum([
  'sonarr',
  'radarr',
  'qbittorrent',
  'sabnzbd',
  'seerr',
  'bazarr',
  'prowlarr',
  'jellyfin',
  'audiobookshelf',
  'grimmory',
  'beszel',
  'uptime-kuma'
]);

const serviceFields = {
  name: z.string().trim().min(1, 'Name is required').max(60),
  type: serviceTypeSchema,
  baseUrl: z.string().trim().min(1, 'Server URL is required').max(500),
  apiKey: z.string().trim().max(1000).optional(),
  username: z.string().trim().max(200).optional(),
  password: z.string().max(1000).optional(),
  headers: z.record(z.string().min(1).max(200), z.string().trim().min(1).max(200)).optional(),
  enabled: z.boolean().optional()
};

export const createServiceSchema = z
  .object(serviceFields)
  .superRefine((value, ctx) => {
    const credential = SERVICE_META[value.type].credential;
    if (credential === 'login') {
      if (!value.username) ctx.addIssue({ code: 'custom', path: ['username'], message: 'Username is required' });
      if (!value.password) ctx.addIssue({ code: 'custom', path: ['password'], message: 'Password is required' });
    } else if (credential === 'apiKey' && !value.apiKey) {
      ctx.addIssue({ code: 'custom', path: ['apiKey'], message: 'API key is required' });
    }
  });

export const updateServiceSchema = z.object(serviceFields).partial();

export const serviceTestSchema = updateServiceSchema.extend({
  mfaCode: z.string().trim().max(71).optional(),
  otpId: z.string().trim().max(200).optional()
});

export const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores'),
  displayName: z.string().trim().min(1).max(60),
  password: z.string().min(10, 'Use at least 10 characters').max(200)
});

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(1000)
});

export const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(1000),
  newPassword: z.string().min(10, 'Use at least 10 characters').max(200)
});

export const addUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores'),
  displayName: z.string().trim().min(1).max(60),
  password: z.string().min(10, 'Use at least 10 characters').max(200)
});

export const adminLoginSchema = z.object({
  token: z.string().trim().min(1).max(500)
});

export const adminUserSchema = addUserSchema.extend({
  role: z.enum(['owner', 'member']).default('member')
});

export const adminRoleSchema = z.object({
  role: z.enum(['owner', 'member'])
});

export const adminPasswordSchema = z.object({
  newPassword: z.string().min(10, 'Use at least 10 characters').max(200)
});

export const monitorSchema = z.object({
  monitored: z.boolean(),
  seasonNumber: z.number().int().min(0).max(100).optional()
});

export const searchLibrarySchema = z.object({
  seasonNumber: z.number().int().min(0).max(100).optional()
});

export const releaseQuerySchema = z.object({
  seriesId: z.coerce.number().int().positive().optional(),
  movieId: z.coerce.number().int().positive().optional()
});

export const grabSchema = z.object({
  guid: z.string().min(1).max(4000),
  indexerId: z.coerce.number().int().nonnegative()
});

export const addMediaSchema = z.object({
  lookupId: z.string().min(1).max(100),
  qualityProfileId: z.coerce.number().int().positive(),
  rootFolderPath: z.string().min(1).max(1000),
  monitored: z.boolean().default(true),
  search: z.boolean().default(true),
  seasonNumbers: z.array(z.number().int().min(0).max(100)).optional(),
  monitor: z.enum(SERIES_MONITORS).optional()
});

export const downloadActionSchema = z.object({
  action: z.enum(['pause', 'resume', 'delete', 'recheck', 'reannounce']),
  hashes: z.array(z.string().min(1).max(200)).max(200).optional(),
  all: z.boolean().optional(),
  deleteFiles: z.boolean().optional()
});

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(500),
    auth: z.string().min(1).max(500)
  })
});

export const notificationPreferencesSchema = z.object({
  preferences: z
    .array(
      z.object({
        category: z.enum(['library', 'health', 'test']),
        inApp: z.boolean(),
        push: z.boolean()
      })
    )
    .min(1)
    .max(3)
});

export const integrationRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(3, 'Tell us a little more about the integration')
    .max(1000, 'Keep the request under 1000 characters'),
  contact: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((value) => value || undefined)
    .refine(
      (value) => value === undefined || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      'Enter a valid email address'
    )
});

export const adminIntegrationRequestStatusSchema = z.object({
  status: z.enum(['new', 'handled'])
});

export const grantSchema = z.object({
  serviceIds: z.array(z.string().uuid()).max(100)
});
