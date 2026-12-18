import { Hono } from "hono";
import type { Env } from "./auth";

// 公開API
export const gameApi = new Hono<{ Bindings: Env }>();