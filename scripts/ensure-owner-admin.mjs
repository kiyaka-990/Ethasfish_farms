// One-off maintenance script: make sure the owner's Clerk account is linked
// to an active admin StaffProfile. Run with production env vars available
// (DATABASE_URL + CLERK_SECRET_KEY); safe to run repeatedly.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const OWNER_EMAIL = (process.env.OWNER_ADMIN_EMAIL || 'kiyakaokullu@gmail.com').trim().toLowerCase();
const OWNER_NAME = process.env.OWNER_ADMIN_NAME || 'okulluz';

async function findClerkUser(email) {
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret) {
    console.log('[ensure-admin] CLERK_SECRET_KEY not available at build time');
    return null;
  }
  const headers = { Authorization: `Bearer ${secret}` };
  let users = [];
  try {
    const r1 = await fetch(`https://api.clerk.com/v1/users?email_address=${encodeURIComponent(email)}&limit=10`, { headers });
    if (r1.ok) {
      const j = await r1.json();
      users = Array.isArray(j) ? j : [];
      console.log('[ensure-admin] clerk email lookup count:', users.length);
    } else {
      console.log('[ensure-admin] clerk email lookup status:', r1.status, (await r1.text()).slice(0, 200));
    }
    if (users.length === 0) {
      for (let offset = 0; offset < 1000; offset += 100) {
        const r = await fetch(`https://api.clerk.com/v1/users?limit=100&offset=${offset}`, { headers });
        if (!r.ok) {
          console.log('[ensure-admin] clerk list status:', r.status, (await r.text()).slice(0, 200));
          break;
        }
        const page = await r.json();
        if (!Array.isArray(page) || page.length === 0) break;
        users.push(...page);
        if (page.length < 100) break;
      }
      console.log('[ensure-admin] clerk list total:', users.length);
    }
  } catch (e) {
    console.log('[ensure-admin] clerk lookup failed:', e.message);
    return null;
  }

  const matches = users.filter((u) =>
    (u.email_addresses || []).some((e) => (e.email_address || '').toLowerCase() === email)
  );
  console.log('[ensure-admin] clerk matches:', matches.map((u) => u.id));
  if (matches.length === 0) return null;
  const verified = (u) =>
    (u.email_addresses || []).some(
      (e) => (e.email_address || '').toLowerCase() === email && e.verification?.status === 'verified'
    )
      ? 1
      : 0;
  matches.sort((a, b) => verified(b) - verified(a));
  return matches[0].id;
}

async function main() {
  const before = await prisma.staffProfile.findMany({ orderBy: { createdAt: 'asc' } });
  console.log(
    '[ensure-admin] staff before:',
    JSON.stringify(
      before.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        role: r.role,
        active: r.active,
        clerkUserId: r.clerkUserId
      }))
    )
  );

  const clerkUserId = await findClerkUser(OWNER_EMAIL);
  const emailRow = await prisma.staffProfile.findFirst({
    where: { email: { equals: OWNER_EMAIL, mode: 'insensitive' } }
  });
  const idRow = clerkUserId ? await prisma.staffProfile.findUnique({ where: { clerkUserId } }) : null;
  console.log(
    '[ensure-admin] emailRow:',
    emailRow ? { id: emailRow.id, email: emailRow.email, name: emailRow.name, role: emailRow.role, active: emailRow.active, clerkUserId: emailRow.clerkUserId } : null
  );
  console.log(
    '[ensure-admin] idRow:',
    idRow ? { id: idRow.id, email: idRow.email, name: idRow.name, role: idRow.role, active: idRow.active } : null
  );

  // If Clerk couldn't be reached, reset to a pending link so the next
  // sign-in with the owner email claims the row automatically.
  const targetLink = clerkUserId || `pending:${OWNER_EMAIL}:${Date.now()}`;
  let target = emailRow || idRow || null;

  if (target) {
    if (clerkUserId) {
      const holder = await prisma.staffProfile.findUnique({ where: { clerkUserId } });
      if (holder && holder.id !== target.id) {
        await prisma.staffProfile.update({
          where: { id: holder.id },
          data: { clerkUserId: `pending:${holder.email}:${Date.now()}` }
        });
        console.log('[ensure-admin] freed stale Clerk link on', holder.email);
      }
    }
    target = await prisma.staffProfile.update({
      where: { id: target.id },
      data: {
        clerkUserId: targetLink,
        email: OWNER_EMAIL,
        role: 'admin',
        active: true,
        name: target.name || OWNER_NAME
      }
    });
  } else {
    target = await prisma.staffProfile.create({
      data: {
        clerkUserId: targetLink,
        email: OWNER_EMAIL,
        name: OWNER_NAME,
        role: 'admin',
        active: true
      }
    });
  }

  console.log(
    '[ensure-admin] owner staff ready:',
    JSON.stringify({
      id: target.id,
      email: target.email,
      name: target.name,
      role: target.role,
      active: target.active,
      clerkUserId: target.clerkUserId,
      linkedToClerk: Boolean(clerkUserId)
    })
  );
  const after = await prisma.staffProfile.findMany({ orderBy: { createdAt: 'asc' } });
  console.log(
    '[ensure-admin] staff after:',
    JSON.stringify(
      after.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        role: r.role,
        active: r.active,
        clerkUserId: r.clerkUserId
      }))
    )
  );
}

main()
  .catch((e) => {
    console.error('[ensure-admin] failed:', e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
