import { Hono } from "hono";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { createDb } from "../db";
import { playerFeedbacks, playerReports, players, supportTicketMessages, supportTickets } from "../db/game-schema";
import { playerAuth, type PlayerAuthEnv } from "../middleware/player-auth";
import { err, ok, zodMessage, verifyTitleApiKeyForRequest } from "./player";

export const supportApi = new Hono<PlayerAuthEnv>();

supportApi.use("*", playerAuth);
supportApi.use("*", async (c, next) => {
  const { titleId } = c.get("playerAuth");
  const apiKeyError = await verifyTitleApiKeyForRequest(c, titleId);
  if (apiKeyError) return apiKeyError;
  await next();
});

function utcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
}

function isUniqueConstraintError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.includes("UNIQUE constraint failed") || msg.includes("SQLITE_CONSTRAINT");
}

const createTicketSchema = z.object({
  category: z.enum(["account", "billing", "gameplay", "bug", "other"]),
  subject: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(5000),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
});

const createReportSchema = z.object({
  targetPlayerId: z.string().trim().min(1),
  reason: z.enum(["cheating", "harassment", "inappropriate_name", "spam", "other"]),
  summary: z.string().trim().min(1).max(2000),
  evidence: z.string().trim().max(1000).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
});

const createFeedbackSchema = z.object({
  type: z.enum(["bug", "suggestion", "opinion", "other"]),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(5000),
  rating: z.number().int().min(1).max(5).optional(),
});

supportApi.post("/support/tickets", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createTicketSchema.safeParse(body);
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { playerId, titleId } = c.get("playerAuth");
  const db = createDb(c.env.DB);

  // Ensure player belongs to token's title (defense in depth)
  const player = await db.select({ id: players.id }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get();
  if (!player) return err(c, "NOT_FOUND", "Player not found.", 404);

  const dayKey = utcDayKey();
  const ticketId = newId("tck");
  const messageId = newId("stm");

  try {
    await db.insert(supportTickets).values({
      id: ticketId,
      titleId,
      playerId,
      dayKey,
      category: parsed.data.category,
      subject: parsed.data.subject,
      status: "open",
      priority: parsed.data.priority ?? "medium",
      assignedToUserId: null,
      internalNote: "",
    });
    await db.insert(supportTicketMessages).values({
      id: messageId,
      ticketId,
      authorType: "player",
      authorUserId: null,
      authorPlayerId: playerId,
      body: parsed.data.body,
    });
  } catch (e) {
    if (isUniqueConstraintError(e)) {
      return err(c, "CONFLICT", "Support ticket already submitted for today (UTC). Please try again tomorrow.", 409);
    }
    throw e;
  }

  return ok(c, { ticketId, dayKey }, 201);
});

supportApi.post("/support/reports", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createReportSchema.safeParse(body);
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { playerId, titleId } = c.get("playerAuth");
  const db = createDb(c.env.DB);

  const player = await db.select({ id: players.id }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get();
  if (!player) return err(c, "NOT_FOUND", "Player not found.", 404);

  if (parsed.data.targetPlayerId === playerId) {
    return err(c, "INVALID_REQUEST", "You cannot report yourself.", 400);
  }

  // Ensure target belongs to same title
  const target = await db.select({ id: players.id }).from(players).where(and(eq(players.id, parsed.data.targetPlayerId), eq(players.titleId, titleId))).get();
  if (!target) return err(c, "NOT_FOUND", "Target player not found.", 404);

  const dayKey = utcDayKey();
  const id = newId("rpt");

  try {
    await db.insert(playerReports).values({
      id,
      titleId,
      reporterPlayerId: playerId,
      targetPlayerId: parsed.data.targetPlayerId,
      dayKey,
      reason: parsed.data.reason,
      severity: parsed.data.severity ?? "medium",
      status: "new",
      summary: parsed.data.summary,
      evidence: parsed.data.evidence ?? null,
      handledByUserId: null,
    });
  } catch (e) {
    if (isUniqueConstraintError(e)) {
      return err(c, "CONFLICT", "Report already submitted for today (UTC). Please try again tomorrow.", 409);
    }
    throw e;
  }

  return ok(c, { reportId: id, dayKey }, 201);
});

supportApi.post("/support/feedback", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createFeedbackSchema.safeParse(body);
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { playerId, titleId } = c.get("playerAuth");
  const db = createDb(c.env.DB);

  const player = await db.select({ id: players.id }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get();
  if (!player) return err(c, "NOT_FOUND", "Player not found.", 404);

  const dayKey = utcDayKey();
  const id = newId("fb");

  try {
    await db.insert(playerFeedbacks).values({
      id,
      titleId,
      playerId,
      dayKey,
      type: parsed.data.type,
      feedbackTitle: parsed.data.title,
      body: parsed.data.body,
      rating: parsed.data.rating ?? null,
      status: "new",
      adminNote: "",
      linkedIssue: "",
    });
  } catch (e) {
    if (isUniqueConstraintError(e)) {
      return err(c, "CONFLICT", "Feedback already submitted for today (UTC). Please try again tomorrow.", 409);
    }
    throw e;
  }

  return ok(c, { feedbackId: id, dayKey }, 201);
});
