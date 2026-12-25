import { Hono } from "hono";
import { and, desc, eq, inArray } from "drizzle-orm";
import { createDb } from "../db";
import { user } from "../db/auth-schema";
import { players, playerReports, playerFeedbacks, supportTickets, supportTicketMessages } from "../db/game-schema";
import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";
import type { Env } from "../auth";
import { z } from "zod";
import { getActor } from "./admin-shared";

export const supportAdminApi = new Hono<{ Bindings: Env }>();
supportAdminApi.use("*", adminOnly);

const TICKET_STATUSES = ["open", "in_progress", "waiting", "resolved", "closed"] as const;
const TICKET_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
const REPORT_STATUSES = ["new", "investigating", "action_taken", "dismissed"] as const;
const REPORT_SEVERITIES = ["low", "medium", "high", "critical"] as const;
const FEEDBACK_STATUSES = ["new", "reviewing", "planned", "done", "declined"] as const;

const updateTicketSchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assignedToUserId: z.string().nullable().optional(),
  internalNote: z.string().max(2000).optional(),
});

const replySchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

const updateReportSchema = z.object({
  status: z.enum(REPORT_STATUSES).optional(),
  severity: z.enum(REPORT_SEVERITIES).optional(),
  handledByUserId: z.string().nullable().optional(),
});

const updateFeedbackSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES).optional(),
  adminNote: z.string().max(2000).optional(),
  linkedIssue: z.string().max(200).optional(),
});

function zodMessage(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid request.";
  const path = first.path.length > 0 ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
}

function toIso(ms: number | null | undefined): string | null {
  if (ms == null) return null;
  return new Date(ms).toISOString();
}

async function loadUserNameMap(db: ReturnType<typeof createDb>, ids: string[]) {
  const uniq = Array.from(new Set(ids.filter((v): v is string => !!v)));
  if (uniq.length === 0) return new Map<string, string>();
  const rows = await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, uniq)).all();
  return new Map(rows.map((r) => [r.id, r.name]));
}

// --- Tickets ---

supportAdminApi.get("/:titleId/tickets", requirePermission("users", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const rows = await db
    .select({
      ticket: supportTickets,
      playerDisplayName: players.displayName,
    })
    .from(supportTickets)
    .innerJoin(players, eq(supportTickets.playerId, players.id))
    .where(eq(supportTickets.titleId, titleId))
    .orderBy(desc(supportTickets.updatedAt))
    .all();

  const assigneeMap = await loadUserNameMap(db, rows.map((r) => r.ticket.assignedToUserId).filter((v): v is string => !!v));
  const ticketIds = rows.map((r) => r.ticket.id);
  const messages = ticketIds.length === 0
    ? []
    : await db.select().from(supportTicketMessages).where(inArray(supportTicketMessages.ticketId, ticketIds)).orderBy(supportTicketMessages.createdAt).all();
  const msgAuthorMap = await loadUserNameMap(db, messages.map((m) => m.authorUserId).filter((v): v is string => !!v));
  const msgByTicket = new Map<string, typeof messages>();
  for (const m of messages) {
    const arr = msgByTicket.get(m.ticketId) ?? [];
    arr.push(m);
    msgByTicket.set(m.ticketId, arr);
  }

  return c.json({
    success: true,
    tickets: rows.map(({ ticket: t, playerDisplayName }) => ({
      id: t.id,
      titleId: t.titleId,
      playerId: t.playerId,
      playerName: playerDisplayName,
      dayKey: t.dayKey,
      category: t.category,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      assignedToUserId: t.assignedToUserId,
      assigneeName: t.assignedToUserId ? (assigneeMap.get(t.assignedToUserId) ?? null) : null,
      internalNote: t.internalNote,
      createdAt: toIso(t.createdAt),
      updatedAt: toIso(t.updatedAt),
      messages: (msgByTicket.get(t.id) ?? []).map((m) => ({
        id: m.id,
        authorType: m.authorType,
        authorUserId: m.authorUserId,
        authorName: m.authorUserId ? (msgAuthorMap.get(m.authorUserId) ?? "Staff") : playerDisplayName,
        body: m.body,
        createdAt: toIso(m.createdAt),
      })),
    })),
  });
});

supportAdminApi.put("/tickets/:ticketId", requirePermission("users", "update"), async (c) => {
  const ticketId = c.req.param("ticketId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateTicketSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: zodMessage(parsed.error) }, 400);
  const db = createDb(c.env.DB);
  const existing = await db.select({ id: supportTickets.id }).from(supportTickets).where(eq(supportTickets.id, ticketId)).get();
  if (!existing) return c.json({ success: false, error: "Ticket not found" }, 404);

  const patch: Partial<typeof supportTickets.$inferInsert> = {};
  if (parsed.data.status !== undefined) patch.status = parsed.data.status;
  if (parsed.data.priority !== undefined) patch.priority = parsed.data.priority;
  if (parsed.data.assignedToUserId !== undefined) patch.assignedToUserId = parsed.data.assignedToUserId;
  if (parsed.data.internalNote !== undefined) patch.internalNote = parsed.data.internalNote;
  if (Object.keys(patch).length === 0) return c.json({ success: true });

  await db.update(supportTickets).set(patch).where(eq(supportTickets.id, ticketId));
  return c.json({ success: true });
});

supportAdminApi.post("/tickets/:ticketId/messages", requirePermission("users", "update"), async (c) => {
  const ticketId = c.req.param("ticketId");
  const body = await c.req.json().catch(() => null);
  const parsed = replySchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: zodMessage(parsed.error) }, 400);

  const actor = await getActor(c);
  if (!actor) return c.json({ success: false, error: "Forbidden" }, 403);

  const db = createDb(c.env.DB);
  const existing = await db.select({ id: supportTickets.id, status: supportTickets.status }).from(supportTickets).where(eq(supportTickets.id, ticketId)).get();
  if (!existing) return c.json({ success: false, error: "Ticket not found" }, 404);

  const id = `stm_${crypto.randomUUID().replace(/-/g, "")}`;
  await db.insert(supportTicketMessages).values({
    id,
    ticketId,
    authorType: "staff",
    authorUserId: actor.id,
    authorPlayerId: null,
    body: parsed.data.body,
  });
  // If staff replies to an open ticket, move to in_progress for convenience.
  if (existing.status === "open") {
    await db.update(supportTickets).set({ status: "in_progress" }).where(eq(supportTickets.id, ticketId));
  } else {
    await db.update(supportTickets).set({ updatedAt: Date.now() }).where(eq(supportTickets.id, ticketId));
  }
  return c.json({ success: true, messageId: id });
});

// --- Reports ---

supportAdminApi.get("/:titleId/reports", requirePermission("users", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);
  const rows = await db
    .select({
      report: playerReports,
      reporterName: players.displayName,
    })
    .from(playerReports)
    .innerJoin(players, eq(playerReports.reporterPlayerId, players.id))
    .where(eq(playerReports.titleId, titleId))
    .orderBy(desc(playerReports.createdAt))
    .all();

  const targetIds = Array.from(new Set(rows.map((r) => r.report.targetPlayerId)));
  const targetRows = targetIds.length === 0
    ? []
    : await db.select({ id: players.id, name: players.displayName }).from(players).where(inArray(players.id, targetIds)).all();
  const targetMap = new Map(targetRows.map((r) => [r.id, r.name]));
  const handlerMap = await loadUserNameMap(db, rows.map((r) => r.report.handledByUserId).filter((v): v is string => !!v));

  return c.json({
    success: true,
    reports: rows.map(({ report: r, reporterName }) => ({
      id: r.id,
      titleId: r.titleId,
      reporterPlayerId: r.reporterPlayerId,
      reporterName,
      targetPlayerId: r.targetPlayerId,
      targetName: targetMap.get(r.targetPlayerId) ?? r.targetPlayerId,
      dayKey: r.dayKey,
      reason: r.reason,
      severity: r.severity,
      status: r.status,
      summary: r.summary,
      evidence: r.evidence,
      handledByUserId: r.handledByUserId,
      handledByName: r.handledByUserId ? (handlerMap.get(r.handledByUserId) ?? null) : null,
      createdAt: toIso(r.createdAt),
      updatedAt: toIso(r.updatedAt),
    })),
  });
});

supportAdminApi.put("/reports/:reportId", requirePermission("users", "update"), async (c) => {
  const reportId = c.req.param("reportId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateReportSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: zodMessage(parsed.error) }, 400);
  const db = createDb(c.env.DB);
  const existing = await db.select({ id: playerReports.id }).from(playerReports).where(eq(playerReports.id, reportId)).get();
  if (!existing) return c.json({ success: false, error: "Report not found" }, 404);

  const patch: Partial<typeof playerReports.$inferInsert> = {};
  if (parsed.data.status !== undefined) patch.status = parsed.data.status;
  if (parsed.data.severity !== undefined) patch.severity = parsed.data.severity;
  if (parsed.data.handledByUserId !== undefined) patch.handledByUserId = parsed.data.handledByUserId;
  if (Object.keys(patch).length === 0) return c.json({ success: true });

  await db.update(playerReports).set(patch).where(eq(playerReports.id, reportId));
  return c.json({ success: true });
});

// --- Feedback ---

supportAdminApi.get("/:titleId/feedback", requirePermission("users", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);
  const rows = await db
    .select({
      feedback: playerFeedbacks,
      playerName: players.displayName,
    })
    .from(playerFeedbacks)
    .innerJoin(players, eq(playerFeedbacks.playerId, players.id))
    .where(eq(playerFeedbacks.titleId, titleId))
    .orderBy(desc(playerFeedbacks.createdAt))
    .all();

  return c.json({
    success: true,
    feedback: rows.map(({ feedback: f, playerName }) => ({
      id: f.id,
      titleId: f.titleId,
      playerId: f.playerId,
      playerName,
      dayKey: f.dayKey,
      type: f.type,
      feedbackTitle: f.feedbackTitle,
      body: f.body,
      rating: f.rating,
      status: f.status,
      adminNote: f.adminNote,
      linkedIssue: f.linkedIssue,
      createdAt: toIso(f.createdAt),
      updatedAt: toIso(f.updatedAt),
    })),
  });
});

supportAdminApi.put("/feedback/:feedbackId", requirePermission("users", "update"), async (c) => {
  const feedbackId = c.req.param("feedbackId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateFeedbackSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: zodMessage(parsed.error) }, 400);
  const db = createDb(c.env.DB);
  const existing = await db.select({ id: playerFeedbacks.id }).from(playerFeedbacks).where(eq(playerFeedbacks.id, feedbackId)).get();
  if (!existing) return c.json({ success: false, error: "Feedback not found" }, 404);

  const patch: Partial<typeof playerFeedbacks.$inferInsert> = {};
  if (parsed.data.status !== undefined) patch.status = parsed.data.status;
  if (parsed.data.adminNote !== undefined) patch.adminNote = parsed.data.adminNote;
  if (parsed.data.linkedIssue !== undefined) patch.linkedIssue = parsed.data.linkedIssue;
  if (Object.keys(patch).length === 0) return c.json({ success: true });

  await db.update(playerFeedbacks).set(patch).where(eq(playerFeedbacks.id, feedbackId));
  return c.json({ success: true });
});
