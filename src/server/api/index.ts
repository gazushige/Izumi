import { Hono } from "hono";
import type { Env } from "../auth";
import { signApi } from "./signin";

// 公開API (/api/v1)
export const gameApi = new Hono<{ Bindings: Env }>();

gameApi.route("/",signApi)