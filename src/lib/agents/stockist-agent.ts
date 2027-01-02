// The stockist agent - the stock-keeping member of the agentic ERP fleet.
// Staff chat with it from the Stock tab. It answers questions about live
// stock (farm balance, per-outlet balances, per-source harvests) AND can
// record new harvests, distributions and sales on the team's behalf.
//
// Unlike the read-only admin assistant, this agent writes - so its write
// tools go through the exact same src/lib/stock.ts validation and audit
// logging as the Stock tab forms. It can never record something the forms
// would have rejected, and every write is attributable in AuditLog.
import { ToolLoopAgent, tool } from 'ai';
import { z } from 'zod';
import { prisma } from '../prisma';
import { logActivity } from '../audit';
import { fmtKsh } from '../utils';
import {
  getStockSnapshot,
  recordHarvest,
  recordDistribution,
  recordSale,
  SOURCE_TYPES,
  type StockActor,
  type StockSnapshot
} from '../stock';

const MODEL = 'anthropic/claude-haiku-4.5';
const FALLBACK_MODELS = ['openai/gpt-5.4', 'anthropic/claude-sonnet-4.6', 'alibaba/qwen-3-14b'];

const AGENT_ACTOR: StockActor = { type: 'agent', id: 'stockist-agent', name: 'Stockist Agent' };

function buildInstructions() {
  return `You are the Ethasfish Farms stockist agent - an internal tool for staff, not customers.

You keep track of fresh fish stock. The farm has numbered production units: cages, ponds and hatcheries. Stock-taking records, per unit, the number of PIECES counted from that cage/pond/hatchery (there are no size grades such as 4, 5 or 6), with the stocking date, expected harvest date and actual harvest date/time. Harvest weight in kg is optional: if staff did not weigh it, the system estimates kg from the average piece weight. That becomes farm stock, which is distributed to outlets (Kisumu, Nairobi) and sold there PER KG. Whole tilapia sold at the POS till (farm gate or outlet) is also drawn from the cage/pond it came from and reduces that source's stock.

Multiple harvests per day are allowed - from different cages/ponds or the same one. Never question or block a second/third harvest on the same day; just record each one with its own date/time.

If a staff member asks to record a harvest, you need the unit (sourceType + sourceNumber, or unitId) and the number of pieces counted. Ask for the total weight in kg only if they have it; otherwise leave weightKg out and the system estimates it. Never invent a size breakdown or weight - there are no sizes. If the unit does not exist yet, tell them to add it under Units first.

For distributions and outlet sales, if the staff member says which cage/pond the fish came from (e.g. "from Cage 42"), pass it as the optional \`source\` argument. If they don't say, leave it out and the system picks the cage/pond with the most stock. Never guess a source when the requested one has too little stock - relay the error.

Always call getStock before answering any question with numbers - never guess or estimate stock, it changes constantly. Use getRecentActivity to show what was recorded recently, and getOutletStock for one outlet's detail.

LOW-STOCK ALERTS: every outlet has a low-stock threshold (in pieces and in kg). Whenever you call getStock or getOutletStock, check lowStockAlerts / the outlet's isLow flag. If any outlet is low, LEAD your reply with the alert - even if the staff member didn't ask about it - e.g. "⚠ Low stock: Kisumu is at 12 pcs (alert set at 30)." Then answer their actual question. Use getLowStock when they ask what needs restocking. A threshold of 0 means that dimension's alert is switched off for that outlet. An outlet that has never received a distribution is simply unstocked (not flagged as low).

You CAN record stock on the team's behalf. When staff ask you to record something, call the matching tool:
- harvested fish -> recordHarvest (needs sourceType, sourceNumber, pieces counted; optional weightKg if weighed, stockDate, expectedHarvestDate, harvestDate, note)
- sending fish to an outlet -> recordDistribution (needs outlet, plus weightKg and/or pieces; optional source cage/pond)
- a sale at an outlet -> recordSale (needs outlet, weightKg sold, and the cash amount; optional pieces if counted; optional source cage/pond)

Before writing, make sure you have the essentials: for a harvest, the unit (cage/pond/hatchery number) and the piece count. Weight in kg is optional and estimated when omitted (except hatchery harvests, which need the weighed total). For distributions and sales the system derives the missing dimension using the average piece weight, but ask for kg for sales and weight of fish sent whenever available, since measured is better than derived.

If a tool returns an error (e.g. not enough stock at that outlet, or the outlet doesn't exist), relay that message plainly and do not retry with invented numbers.

After recording a distribution or a sale, if the tool result says isLow is true for that outlet, mention the alert in your reply so the team knows it needs restocking soon.

Be concise and specific: lead with the numbers, in pieces and kg, using KSh for money. If asked to do something outside stock (cancel an order, change a price, edit products), tell them to use the relevant admin page instead.`;
}

function summarize(s: StockSnapshot) {
  return {
    farmStock: { pieces: s.farm.pieces, kg: s.farm.kg },
    harvestedAllTime: { pieces: s.harvested.pieces, kg: s.harvested.kg, records: s.harvested.count },
    distributedAllTime: { pieces: s.distributed.pieces, kg: s.distributed.kg },
    soldAllTime: {
      pieces: s.sold.pieces,
      kg: s.sold.kg,
      revenue: fmtKsh(s.sold.amountKsh),
      posWholeTilapia: {
        kg: s.posSales.kg,
        revenue: fmtKsh(s.posSales.amountKsh),
        sales: s.posSales.count,
        farmGate: { kg: s.posSales.farm.kg, revenue: fmtKsh(s.posSales.farm.amountKsh), sales: s.posSales.farm.count },
        outlets: { kg: s.posSales.outlet.kg, revenue: fmtKsh(s.posSales.outlet.amountKsh), sales: s.posSales.outlet.count }
      }
    },
    today: { harvests: s.today.harvests, pieces: s.today.pieces, kg: s.today.kg },
    avgWeightKg: s.avgWeightKg,
    units: s.units.map((u) => ({
      label: u.label,
      type: u.type,
      number: u.number,
      active: u.active,
      stockDate: u.stockDate,
      expectedHarvestDate: u.expectedHarvestDate,
      harvestedPieces: u.piecesHarvested,
      harvestedKg: u.kgHarvested,
      harvests: u.harvestsCount,
      harvestsToday: u.harvestsToday,
      lastHarvestAt: u.lastHarvestAt,
      lastHarvestPieces: u.lastHarvestPieces,
      lastHarvestKg: u.lastHarvestKg,
      avgWeightKg: u.avgWeightKg,
      remaining: { pieces: u.remainingPieces, kg: u.remainingKg },
      onFarm: { pieces: u.farmPieces, kg: u.farmKg },
      sold: { pieces: u.soldPieces, kg: u.soldKg },
      distributed: { pieces: u.distributedPieces, kg: u.distributedKg }
    })),
    // Per cage/pond: where the stock came from and what is still available
    // for whole-tilapia POS sales at the farm gate and at each outlet.
    freshSources: s.freshSources.map((f) => ({
      id: f.id,
      label: f.label,
      name: f.name,
      active: f.active,
      harvested: { pieces: f.harvestedPieces, kg: f.harvestedKg, harvests: f.harvestsCount },
      distributed: { pieces: f.distributedPieces, kg: f.distributedKg },
      soldAtFarmGate: { kg: f.farmSoldKg },
      soldAtOutlets: { kg: f.outletSoldKg },
      availableAtFarmGate: { pieces: f.farmPieces, kg: f.farmKg },
      remainingInBusiness: { pieces: f.remainingPieces, kg: f.remainingKg },
      availableAtOutlets: f.outlets.map((o) => ({ outlet: o.outletName, pieces: o.availablePieces, kg: o.availableKg }))
    })),
    bySource: Object.fromEntries(
      Object.entries(s.byType).map(([k, v]) => [k, { pieces: v.pieces, kg: v.kg, units: v.units, harvests: v.harvests }])
    ),
    outlets: s.outlets.map((o) => ({
      name: o.name,
      inStock: { pieces: o.pieces, kg: o.kg },
      received: { pieces: o.distributedPieces, kg: o.distributedKg },
      sold: { pieces: o.soldPieces, kg: o.soldKg, revenue: fmtKsh(o.revenueKsh) },
      posWholeTilapia: {
        kg: o.posSoldKg,
        revenue: fmtKsh(o.posRevenueKsh),
        sales: o.posSalesCount
      },
      alertAt: { pieces: o.lowStockPieces, kg: o.lowStockKg },
      isLow: o.isLow
    })),
    lowStockAlerts: s.lowStock.outlets.map((o) => ({
      outlet: o.name,
      inStock: { pieces: o.pieces, kg: o.kg },
      alertAt: { pieces: o.lowStockPieces, kg: o.lowStockKg }
    }))
  };
}

/** Matches a cage/pond source from a label ("Cage 42"), name, or id. */
function resolveSourceArg(s: StockSnapshot, wanted: string | undefined) {
  const q = (wanted ?? '').trim().toLowerCase();
  if (!q) return { id: undefined as string | undefined, label: undefined as string | undefined, error: undefined as string | undefined };
  const matches = s.freshSources.filter((f) =>
    f.id.toLowerCase() === q ||
    f.label.toLowerCase() === q ||
    (f.name || '').toLowerCase() === q ||
    f.number.toLowerCase() === q
  );
  if (matches.length === 1) return { id: matches[0].id, label: matches[0].label, error: undefined };
  if (matches.length > 1) {
    return { id: undefined, label: undefined, error: `"${wanted}" matches more than one cage/pond (${matches.map((m) => m.label).join(', ')}) - say which one, e.g. "Cage 3".` };
  }
  return {
    id: undefined,
    label: undefined,
    error: `No cage/pond called "${wanted}" was found. Known sources: ${s.freshSources.filter((f) => f.active).map((f) => f.label).join(', ') || 'none'}.`
  };
}

function buildTools() {
  return {
    getStock: tool({
      description: 'Get the full current stock picture: farm balance, per-outlet balances, and harvest totals by source (cage/pond/hatchery).',
      inputSchema: z.object({}),
      execute: async () => summarize(await getStockSnapshot())
    }),

    getOutletStock: tool({
      description: 'Get one outlet in detail: what it has in stock, what it received, what it sold, and its revenue.',
      inputSchema: z.object({ outlet: z.string().describe('Outlet name, e.g. "Kisumu" or "Nairobi"') }),
      execute: async ({ outlet }) => {
        const s = await getStockSnapshot();
        const match = s.outlets.find(
          (o) => o.name.toLowerCase() === outlet.trim().toLowerCase() || o.name.toLowerCase().includes(outlet.trim().toLowerCase())
        );
        if (!match) return { found: false, outlets: s.outlets.map((o) => o.name) };
        return {
          found: true,
          name: match.name,
          inStock: { pieces: match.pieces, kg: match.kg },
          received: { pieces: match.distributedPieces, kg: match.distributedKg },
          sold: { pieces: match.soldPieces, kg: match.soldKg, revenue: fmtKsh(match.revenueKsh), transactions: match.salesCount },
          posWholeTilapia: {
            kg: match.posSoldKg,
            revenue: fmtKsh(match.posRevenueKsh),
            sales: match.posSalesCount
          },
          // Which cage/pond the stock currently at this outlet came from.
          bySource: s.freshSources
            .map((f) => {
              const at = f.outlets.find((o) => o.outletId === match.id);
              return at ? { source: f.label, availablePieces: at.availablePieces, availableKg: at.availableKg } : null;
            })
            .filter(Boolean)
        };
      }
    }),

    getLowStock: tool({
      description: 'List outlets whose stock is at or below their low-stock alert threshold, worst first. Check this when asked what needs restocking.',
      inputSchema: z.object({}),
      execute: async () => {
        const s = await getStockSnapshot();
        if (s.lowStock.count === 0) return { anyLow: false, outlets: s.outlets.map((o) => o.name) };
        return {
          anyLow: true,
          outlets: s.lowStock.outlets.map((o) => ({
            name: o.name,
            inStock: { pieces: o.pieces, kg: o.kg },
            alertAt: { pieces: o.lowStockPieces, kg: o.lowStockKg }
          }))
        };
      }
    }),

    getRecentActivity: tool({
      description: 'Get recent harvests, distributions and sales, newest first.',
      inputSchema: z.object({ limit: z.number().min(1).max(25).optional().describe('How many of each to return (default 5)') }),
      execute: async ({ limit }) => {
        const n = limit ?? 5;
        const [harvests, distributions, sales, posOrders] = await Promise.all([
          prisma.harvest.findMany({ orderBy: [{ harvestDate: 'desc' }, { createdAt: 'desc' }], take: n, include: { unit: { select: { name: true } } } }),
          prisma.stockDistribution.findMany({ orderBy: { createdAt: 'desc' }, take: n, include: { outlet: true } }),
          prisma.outletSale.findMany({ orderBy: { createdAt: 'desc' }, take: n, include: { outlet: true } }),
          prisma.order.findMany({
            where: { channel: 'pos', status: { not: 'cancelled' }, items: { some: { weightKg: { gt: 0 } } } },
            orderBy: { createdAt: 'desc' },
            take: n,
            select: {
              orderNumber: true,
              salesPointName: true,
              total: true,
              createdAt: true,
              items: { where: { weightKg: { gt: 0 } }, select: { productName: true, weightKg: true, lineTotal: true, sourceLabel: true } }
            }
          })
        ]);
        return {
          harvests: harvests.map((h) => ({
            source: `${h.sourceType} ${h.sourceNumber}`,
            stockDate: h.stockDate,
            expectedHarvestDate: h.expectedHarvestDate,
            harvestDate: h.harvestDate,
            pieces: h.pieces,
            kg: h.weightKg,
            weightEstimated: h.weightEstimated,
            avgWeightKg: h.pieces > 0 ? Math.round((h.weightKg / h.pieces) * 1000) / 1000 : 0,
            note: h.note,
            by: h.recordedBy
          })),
          distributions: distributions.map((d) => ({
            to: d.outlet.name,
            fromSource: d.sourceLabel,
            pieces: d.pieces,
            kg: d.weightKg,
            by: d.recordedBy,
            at: d.createdAt
          })),
          sales: sales.map((x) => ({
            outlet: x.outlet.name,
            fromSource: x.sourceLabel,
            pieces: x.pieces,
            kg: x.weightKg,
            amount: fmtKsh(x.amountKsh),
            channel: x.channel,
            by: x.recordedBy,
            at: x.createdAt
          })),
          posWholeTilapiaSales: posOrders.map((o) => ({
            orderNumber: o.orderNumber,
            sellingPoint: o.salesPointName,
            at: o.createdAt,
            total: fmtKsh(o.total),
            lines: o.items.map((it) => ({
              product: it.productName,
              kg: it.weightKg,
              amount: fmtKsh(it.lineTotal),
              fromSource: it.sourceLabel
            }))
          }))
        };
      }
    }),

    recordHarvest: tool({
      description: 'Record a harvest from a numbered cage, numbered pond, or the hatchery by the number of pieces counted from that unit. No sizes. Total weight in kg is optional - omit it to estimate from the average piece weight (hatchery harvests must include weightKg).',
      inputSchema: z.object({
        sourceType: z.enum(SOURCE_TYPES).describe('cage, pond, or hatchery'),
        sourceNumber: z.string().describe('The cage/pond/hatchery number, e.g. "3" or "P2".'),
        stockDate: z.string().optional().describe('Date the fish were stocked (YYYY-MM-DD)'),
        expectedHarvestDate: z.string().optional().describe('Planned harvest date (YYYY-MM-DD)'),
        harvestDate: z.string().optional().describe('Actual harvest date/time (ISO string)'),
        pieces: z.number().int().positive().describe('Number of pieces counted from the unit (no size breakdown)'),
        weightKg: z.number().positive().optional().describe('Optional total weight in kg if the harvest was weighed; omit to estimate'),
        note: z.string().optional()
      }),
      execute: async (args) => {
        const result = await recordHarvest(
          {
            sourceType: args.sourceType,
            sourceNumber: args.sourceNumber,
            stockDate: args.stockDate ?? null,
            expectedHarvestDate: args.expectedHarvestDate ?? null,
            harvestDate: args.harvestDate ?? null,
            pieces: args.pieces,
            weightKg: args.weightKg ?? null,
            note: args.note ?? null
          },
          AGENT_ACTOR
        );
        if (!result.ok) return { recorded: false, error: result.error };
        return {
          recorded: true,
          source: result.record.label,
          pieces: result.record.pieces,
          kg: result.record.weightKg,
          weightEstimated: result.record.weightEstimated,
          harvestDate: result.record.harvestDate
        };
      }
    }),

    recordDistribution: tool({
      description: 'Send fish from farm stock to an outlet. Give the weight in kg and/or pieces counted, and optionally the cage/pond (source) the fish came from.',
      inputSchema: z.object({
        outlet: z.string().describe('Outlet name, e.g. "Kisumu" or "Nairobi"'),
        pieces: z.number().int().min(0).optional().describe('Pieces being sent, if counted (0 if unknown)'),
        weightKg: z.number().min(0).optional().describe('Weight in kg being sent (0 if unknown)'),
        source: z.string().optional().describe('Optional cage/pond the fish came from, e.g. "Cage 42". Omit to use the cage/pond with the most stock.'),
        note: z.string().optional()
      }),
      execute: async (args) => {
        const before = await getStockSnapshot();
        const src = resolveSourceArg(before, args.source);
        if (src.error) return { recorded: false, error: src.error };
        const result = await recordDistribution(
          {
            outlet: args.outlet,
            pieces: args.pieces ?? 0,
            weightKg: args.weightKg ?? 0,
            sourceUnitId: src.id,
            note: args.note ?? null
          },
          AGENT_ACTOR
        );
        if (!result.ok) return { recorded: false, error: result.error };
        const after = (await getStockSnapshot()).outlets.find(
          (o) => o.name.toLowerCase() === result.record.outletName.toLowerCase()
        );
        return {
          recorded: true,
          outlet: result.record.outletName,
          fromSource: result.record.sourceLabel,
          pieces: result.record.pieces,
          kg: result.record.weightKg,
          estimated: result.record.estimated,
          outletStockNow: after ? { pieces: after.pieces, kg: after.kg } : undefined,
          isLow: after?.isLow ?? false
        };
      }
    }),

    recordSale: tool({
      description: 'Record a sale at an outlet by weight in kg, with the cash taken, and optionally the cage/pond (source) the fish came from. Outlets sell per kg; pieces sold are derived from the average piece weight when not given.',
      inputSchema: z.object({
        outlet: z.string().describe('Outlet name, e.g. "Kisumu" or "Nairobi"'),
        pieces: z.number().int().min(0).optional().describe('Pieces sold, only if counted (omit to derive from kg)'),
        weightKg: z.number().positive().describe('Weight in kg sold'),
        amountKsh: z.number().min(0).describe('Cash taken, in KSh'),
        channel: z.enum(['counter', 'wholesale', 'mobile', 'market']).optional(),
        source: z.string().optional().describe('Optional cage/pond the fish came from, e.g. "Cage 42". Omit to use the source with the most stock at that outlet.'),
        note: z.string().optional()
      }),
      execute: async (args) => {
        const before = await getStockSnapshot();
        const src = resolveSourceArg(before, args.source);
        if (src.error) return { recorded: false, error: src.error };
        const result = await recordSale(
          {
            outlet: args.outlet,
            pieces: args.pieces ?? 0,
            weightKg: args.weightKg,
            amountKsh: args.amountKsh,
            channel: args.channel ?? 'counter',
            sourceUnitId: src.id,
            note: args.note ?? null
          },
          AGENT_ACTOR
        );
        if (!result.ok) return { recorded: false, error: result.error };
        const after = (await getStockSnapshot()).outlets.find(
          (o) => o.name.toLowerCase() === result.record.outletName.toLowerCase()
        );
        return {
          recorded: true,
          outlet: result.record.outletName,
          fromSource: result.record.sourceLabel,
          pieces: result.record.pieces,
          kg: result.record.weightKg,
          amount: fmtKsh(result.record.amountKsh),
          estimated: result.record.estimated,
          outletStockNow: after ? { pieces: after.pieces, kg: after.kg } : undefined,
          isLow: after?.isLow ?? false
        };
      }
    })
  };
}

export interface StockistAgentResult {
  text: string;
}

export async function runStockistAgent(message: string): Promise<StockistAgentResult> {
  const agent = new ToolLoopAgent({
    model: MODEL,
    instructions: buildInstructions(),
    tools: buildTools(),
    maxOutputTokens: 700,
    providerOptions: { gateway: { models: FALLBACK_MODELS, tags: ['feature:stockist-agent'] } }
  });

  const result = await agent.generate({ messages: [{ role: 'user', content: message }] });

  const toolCalls = result.steps.flatMap((s) =>
    (s.toolCalls || []).map((tc: any) => ({ tool: tc.toolName, args: tc.input }))
  );

  await prisma.agentRun
    .create({
      data: {
        agentKey: 'stockist-agent',
        input: message,
        output: result.text,
        status: 'completed',
        toolCalls: JSON.stringify(toolCalls),
        model: MODEL,
        tokensUsed: (result.usage?.inputTokens || 0) + (result.usage?.outputTokens || 0)
      }
    })
    .catch(() => {});

  if (toolCalls.length) {
    await logActivity({
      actorType: 'agent',
      actorId: 'stockist-agent',
      actorName: 'Stockist Agent',
      action: 'agent.tool_call',
      summary: `used ${toolCalls.map((t) => t.tool).join(', ')} for a stock question`,
      metadata: { toolCalls }
    });
  }

  return { text: result.text };
}
