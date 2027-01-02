import Link from 'next/link';
import { getStaffSession } from '@/lib/identity';
import { prisma } from '@/lib/prisma';
import { getStockSnapshot, startOfTodayEAT } from '@/lib/stock';
import { fmtKsh } from '@/lib/utils';
import FarmStockDashboard from '@/components/admin/FarmStockDashboard';
import {
  ShoppingBag, TrendingUp, Package, Clock, ArrowRight, Fish, Store,
  CalendarDays, AlertTriangle, Boxes, Scale, Receipt
} from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin Dashboard' };

export default async function AdminHomePage() {
  // AdminLayout already redirects unauthenticated / non-staff visitors.
  const admin = await getStaffSession();
  if (!admin) return null;

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfToday = startOfTodayEAT();
  const DAY = 86400000;

  const [totalOrders, pendingOrders, monthRev, totalRev, recentOrders, productCount, snap, todayOrders] = await Promise.all([
    prisma.order.count(),
    prisma.order.count({ where: { status: 'pending' } }),
    prisma.order.aggregate({ where: { createdAt: { gte: startOfMonth }, paymentStatus: 'paid' }, _sum: { total: true } }),
    prisma.order.aggregate({ where: { paymentStatus: 'paid' }, _sum: { total: true } }),
    prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: { items: true } }),
    prisma.product.count({ where: { active: true } }),
    getStockSnapshot(),
    // Today's sales (EAT calendar day): every non-cancelled order, POS and online.
    prisma.order.findMany({
      where: { createdAt: { gte: startOfToday }, status: { not: 'cancelled' } },
      select: { total: true, channel: true }
    })
  ]);

  const todayTotal = todayOrders.reduce((s, o) => s + o.total, 0);
  const todayPos = todayOrders.filter((o) => o.channel === 'pos');
  const todayOnline = todayOrders.filter((o) => o.channel !== 'pos');
  const todayPosTotal = todayPos.reduce((s, o) => s + o.total, 0);
  const todayOnlineTotal = todayOnline.reduce((s, o) => s + o.total, 0);

  const units = snap.units || [];
  const activeCages = units.filter((u) => u.type === 'cage' && u.active).length;
  const activePonds = units.filter((u) => u.type === 'pond' && u.active).length;
  const activeHatcheries = units.filter((u) => u.type === 'hatchery' && u.active).length;

  const dueUnits = units.filter((u) => {
    if (!u.active || !u.expectedHarvestDate) return false;
    const due = new Date(u.expectedHarvestDate).getTime();
    const last = u.lastHarvestAt ? new Date(u.lastHarvestAt).getTime() : 0;
    if (last && last >= due - DAY) return false; // already harvested for that cycle
    return due <= now.getTime() + 7 * DAY;
  });
  const overdueUnits = dueUnits.filter((u) => new Date(u.expectedHarvestDate!).getTime() < now.getTime());

  const outletPieces = snap.outlets.reduce((n, o) => n + o.pieces, 0);
  const outletKg = Math.round(snap.outlets.reduce((n, o) => n + o.kg, 0) * 100) / 100;

  const farmCards = [
    {
      Icon: Scale,
      label: 'Farm Stock (undistributed)',
      value: `${snap.farm.kg.toLocaleString()} kg`,
      detail: `${snap.farm.pieces.toLocaleString()} pcs · avg ${snap.avgWeightKg || 0} kg/pc`,
      color: 'from-emerald-400/20 to-teal-600/10'
    },
    {
      Icon: Boxes,
      label: 'Production Units',
      value: `${activeCages + activePonds + activeHatcheries} active`,
      detail: `${activeCages} cages · ${activePonds} ponds · ${activeHatcheries} hatcheries`,
      color: 'from-[#3B93CE]/20 to-[#1C6EA8]/10'
    },
    {
      Icon: CalendarDays,
      label: 'Harvests Due (7 days)',
      value: `${dueUnits.length}`,
      detail: dueUnits.length
        ? `${overdueUnits.length} overdue · ${dueUnits.length - overdueUnits.length} due soon`
        : 'Nothing due in the next 7 days',
      color: 'from-amber-400/20 to-orange-600/10'
    },
    {
      Icon: Fish,
      label: 'Harvested Today',
      value: `${snap.today.pieces.toLocaleString()} pcs`,
      detail: `${snap.today.kg.toLocaleString()} kg · ${snap.today.harvests} harvest${snap.today.harvests === 1 ? '' : 's'}`,
      color: 'from-cyan-400/20 to-blue-600/10'
    },
    {
      Icon: Store,
      label: 'Outlets Stock',
      value: `${outletKg.toLocaleString()} kg`,
      detail: `${outletPieces.toLocaleString()} pcs across ${snap.outlets.length} outlet${snap.outlets.length === 1 ? '' : 's'}${snap.lowStock.count ? ` · ${snap.lowStock.count} low` : ''}`,
      color: 'from-violet-400/20 to-purple-600/10'
    },
    {
      Icon: TrendingUp,
      label: 'Paid Revenue (month)',
      value: fmtKsh(monthRev._sum.total || 0),
      detail: `${fmtKsh(totalRev._sum.total || 0)} all time`,
      color: 'from-rose-400/20 to-pink-600/10'
    }
  ];

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">Welcome back,</p>
          <h1 className="font-display text-3xl font-bold text-primary">{admin.name}</h1>
          <p className="text-sm text-muted mt-1">
            Farm control center · {now.toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/stock" className="btn-glass !py-2 !px-3.5 text-xs">
            <Fish className="w-3.5 h-3.5" /> Stock &amp; Outlets
          </Link>
          <Link href="/admin/pos" className="btn-primary !py-2 !px-3.5 text-xs">
            <ShoppingBag className="w-3.5 h-3.5" /> Open Point of Sale
          </Link>
        </div>
      </div>

      {/* Today's total sales - all non-cancelled orders since midnight EAT */}
      <div className="glass-strong rounded-2xl p-4 sm:p-5 border-l-4 border-l-[var(--accent)]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[var(--accent-light)]/25 to-[var(--accent)]/10 flex items-center justify-center">
              <Receipt className="w-5 h-5 text-[var(--accent)]" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted">Total Sales Today (EAT)</p>
              <p className="font-display text-2xl font-bold text-primary leading-tight">{fmtKsh(todayTotal)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border-color)] text-secondary">
              {todayOrders.length} sale{todayOrders.length === 1 ? '' : 's'} today
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] font-medium">
              POS: {fmtKsh(todayPosTotal)} · {todayPos.length} sale{todayPos.length === 1 ? '' : 's'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border-color)] text-secondary">
              Online: {fmtKsh(todayOnlineTotal)} · {todayOnline.length} order{todayOnline.length === 1 ? '' : 's'}
            </span>
          </div>
          <Link href="/admin/orders" className="text-xs text-[var(--accent)] inline-flex items-center gap-1 ml-auto">
            View orders <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
        <p className="text-[10.5px] text-muted mt-2">
          Counts all non-cancelled orders placed since midnight East Africa Time ({startOfToday.toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}).
        </p>
      </div>

      {snap.lowStock.count > 0 && (
        <div className="glass-strong rounded-2xl p-4 border-l-4 border-l-amber-500 flex flex-wrap items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
          <p className="text-sm text-primary font-medium">
            Low stock at {snap.lowStock.count} outlet{snap.lowStock.count === 1 ? '' : 's'}:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {snap.lowStock.outlets.map((o) => (
              <span key={o.id} className="badge !bg-amber-500/15 !border-amber-500/40 !text-amber-500">
                {o.name}: {o.pieces} pcs / {o.kg} kg
              </span>
            ))}
          </div>
          <Link href="/admin/stock" className="text-xs text-[var(--accent)] ml-auto inline-flex items-center gap-1">
            Restock <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {farmCards.map(({ Icon, label, value, detail, color }) => (
          <div key={label} className="glass-strong rounded-2xl p-4">
            <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${color} flex items-center justify-center mb-2.5`}>
              <Icon className="w-4 h-4 text-primary" />
            </div>
            <p className="text-[10px] uppercase tracking-wider text-muted leading-tight">{label}</p>
            <p className="font-display text-lg font-bold text-primary mt-1 leading-tight">{value}</p>
            <p className="text-[10.5px] text-muted mt-1 leading-snug">{detail}</p>
          </div>
        ))}
      </div>

      {/* Per-unit stock: cages, ponds, hatcheries + harvest CRUD */}
      <FarmStockDashboard initial={snap} initialRole={admin.role} refreshOnChange />

      {/* Outlets overview */}
      <div className="glass-strong rounded-3xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-semibold text-primary">Outlets</h2>
          <Link href="/admin/stock" className="text-sm text-[var(--accent)] hover:text-[var(--accent-light)] inline-flex items-center gap-1">
            Send stock / record sale <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
        {snap.outlets.length === 0 ? (
          <p className="text-sm text-muted">No outlets set up yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {snap.outlets.map((o) => (
              <div key={o.id} className={`glass rounded-2xl p-4 ${o.isLow ? 'ring-1 ring-amber-500/50' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-primary flex items-center gap-1.5"><Store className="w-4 h-4 text-[var(--accent)]" /> {o.name}</p>
                  {o.isLow && <span className="badge !bg-amber-500/15 !border-amber-500/40 !text-amber-500 !text-[10px] !py-0.5"><AlertTriangle className="w-3 h-3" /> LOW</span>}
                </div>
                <p className="font-display text-xl font-bold text-primary mt-2">{o.pieces.toLocaleString()} <span className="text-sm font-normal text-secondary">pcs</span> · {o.kg.toLocaleString()} <span className="text-sm font-normal text-secondary">kg</span></p>
                <p className="text-[11px] text-muted mt-1">
                  received {o.distributedPieces.toLocaleString()} pcs · sold {o.soldPieces.toLocaleString()} pcs · {fmtKsh(o.revenueKsh)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="glass-strong rounded-3xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-xl font-semibold text-primary">Recent Orders</h2>
            <Link href="/admin/orders" className="text-sm text-[var(--accent)] hover:text-[var(--accent-light)] inline-flex items-center gap-1">
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-4">
            <div className="glass rounded-xl p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-muted">Total</p>
              <p className="font-display font-bold text-primary">{totalOrders}</p>
            </div>
            <div className="glass rounded-xl p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-muted">Pending</p>
              <p className="font-display font-bold text-primary">{pendingOrders}</p>
            </div>
            <div className="glass rounded-xl p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-muted">Products</p>
              <p className="font-display font-bold text-primary">{productCount}</p>
            </div>
          </div>

          {recentOrders.length === 0 ? (
            <div className="py-10 text-center text-muted text-sm">No orders yet</div>
          ) : (
            <div className="overflow-x-auto -mx-2">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-muted">
                    <th className="px-2 py-2">Order</th>
                    <th className="px-2 py-2">Customer</th>
                    <th className="px-2 py-2">Total</th>
                    <th className="px-2 py-2">Status</th>
                    <th className="px-2 py-2">Payment</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map(o => (
                    <tr key={o.id} className="border-t border-[var(--border-color)]">
                      <td className="px-2 py-2.5 font-mono text-[10.5px]">{o.orderNumber}</td>
                      <td className="px-2 py-2.5">
                        <div className="text-primary">{o.customerName}</div>
                        <div className="text-[10px] text-muted">{o.salesPointName || o.customerPhone}</div>
                      </td>
                      <td className="px-2 py-2.5 font-semibold gradient-text whitespace-nowrap">{fmtKsh(o.total)}</td>
                      <td className="px-2 py-2.5"><span className="badge !text-[10px] !py-0.5">{o.status}</span></td>
                      <td className="px-2 py-2.5">
                        <span className={`text-[11px] font-medium ${o.paymentStatus === 'paid' ? 'text-green-600' : o.paymentStatus === 'failed' ? 'text-red-600' : 'text-amber-600'}`}>
                          {o.paymentStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {admin.role === 'admin' ? <RecentActivity /> : (
          <div className="glass-strong rounded-3xl p-6">
            <h2 className="font-display text-xl font-semibold text-primary mb-2">Quick links</h2>
            <div className="space-y-2 text-sm">
              <Link href="/admin/pos" className="flex items-center gap-2 text-secondary hover:text-primary"><Receipt className="w-4 h-4" /> Point of Sale</Link>
              <Link href="/admin/stock" className="flex items-center gap-2 text-secondary hover:text-primary"><Fish className="w-4 h-4" /> Stock &amp; Harvests</Link>
              <Link href="/admin/orders" className="flex items-center gap-2 text-secondary hover:text-primary"><Package className="w-4 h-4" /> Orders</Link>
              <Link href="/admin/deliveries" className="flex items-center gap-2 text-secondary hover:text-primary"><Clock className="w-4 h-4" /> Deliveries</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

async function RecentActivity() {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10 });
  return (
    <div className="glass-strong rounded-3xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-xl font-semibold text-primary">Recent Activity</h2>
        <Link href="/admin/activity" className="text-sm text-[var(--accent)] hover:text-[var(--accent-light)] inline-flex items-center gap-1">
          Full log <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
      {logs.length === 0 ? (
        <div className="py-8 text-center text-muted text-sm">No activity recorded yet</div>
      ) : (
        <ul className="space-y-3">
          {logs.map(l => (
            <li key={l.id} className="flex items-start gap-3 text-sm">
              <span className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${l.actorType === 'agent' ? 'bg-[var(--accent-light)]' : 'bg-[var(--accent)]'}`} />
              <div className="min-w-0">
                <p className="text-primary">
                  <span className="font-medium">{l.actorName}</span> <span className="text-secondary">{l.summary}</span>
                </p>
                <p className="text-[11px] text-muted">{l.createdAt.toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })} &middot; {l.actorType}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
