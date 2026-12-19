import { z } from 'zod';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { SupabaseClient } from '@supabase/supabase-js';
import { canManageBusiness } from '@maman/shared';

type AdminContext = { client: SupabaseClient; actor: string; role: string };
type Authenticate = (request: FastifyRequest) => Promise<AdminContext | null>;

const uuid = z.string().uuid();
const publicationStatus = z.enum(['DRAFT', 'PUBLISHED', 'HIDDEN', 'ASK_BEFORE_SENDING']);
const positiveUnitRate = z.string()
  .trim()
  .regex(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?$/)
  .refine(value => /[1-9]/.test(value), 'SELL price must be greater than zero.');
const iconPath = z.union([
  z.string().trim().max(500).url().refine(value => {
    try { return new URL(value).protocol === 'https:'; } catch { return false; }
  }),
  z.string().trim().max(300).regex(/^\/(?!\/)[^\s]*$/),
  z.null()
]);
const assetMetadata = z.object({
  symbol: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,16}$/),
  display_name: z.string().trim().min(2).max(80),
  category: z.enum(['LAUNCHED', 'PRE_LAUNCH', 'STABLECOIN', 'OTHER']),
  description: z.string().trim().max(500).nullable().optional(),
  icon_path: iconPath.optional(),
  precision: z.coerce.number().int().min(0).max(18)
}).strict();

export const assetSellWorkflowInput = z.object({
  assetId: uuid.nullable().optional(),
  asset: assetMetadata.nullable().optional(),
  networkId: uuid.nullable().optional(),
  unitRate: positiveUnitRate.nullable().optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).default('NGN'),
  publicationStatus: publicationStatus.default('DRAFT')
}).strict().superRefine((value, context) => {
  const isNew = !value.assetId;
  if (isNew && !value.asset) {
    context.addIssue({ code: 'custom', message: 'Asset name, symbol and category are required for a new asset.' });
  }
  if ((value.unitRate == null) !== (value.networkId == null)) {
    context.addIssue({ code: 'custom', message: 'Select a network and enter a SELL price together.' });
  }
  if (value.publicationStatus === 'PUBLISHED' && (value.unitRate == null || value.networkId == null)) {
    context.addIssue({ code: 'custom', message: 'A published asset needs a positive SELL price and network.' });
  }
});

export function registerAdminAssetWorkflowRoutes(app: FastifyInstance, authenticate: Authenticate) {
  app.post('/api/v1/admin/config/assets/workflow', async (request, reply: FastifyReply) => {
    const auth = await authenticate(request);
    if (!auth) return reply.code(401).send({ ok: false, error: 'Administrator authentication required.' });
    if (!canManageBusiness(auth.role)) return reply.code(403).send({ ok: false, error: 'This role cannot manage business settings.' });

    const parsed = assetSellWorkflowInput.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.issues[0]?.message ?? 'Please check the asset and SELL price.' });
    const input = parsed.data;
    const isNew = !input.assetId;
    const assetData = input.asset ? {
      symbol: input.asset.symbol,
      display_name: input.asset.display_name,
      category: input.asset.category,
      description: input.asset.description ?? null,
      icon_path: input.asset.icon_path ?? null,
      precision: input.asset.precision
    } : null;

    const result = await auth.client.rpc('admin_save_asset_sell_workflow', {
      p_asset_id: input.assetId ?? null,
      p_asset_data: assetData,
      p_network_id: input.networkId ?? null,
      p_unit_rate: input.unitRate ?? null,
      p_currency: input.currency,
      p_publication_status: input.publicationStatus,
      p_actor: auth.actor
    });
    if (result.error) {
      request.log.error({ err: result.error }, 'Admin asset and SELL rate transaction failed');
      return reply.code(409).send({ ok: false, error: 'Asset and SELL price could not be saved. Check for a duplicate symbol, enabled network and valid price.' });
    }
    return reply.code(isNew ? 201 : 200).send({ ok: true, data: result.data });
  });
}
