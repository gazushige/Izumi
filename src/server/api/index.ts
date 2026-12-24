import { Hono } from "hono";
import type { Env } from "../auth";
import { signApi } from "./accounts";
import { playerApi } from "./player";

// 公開API (/api/v1)
export const gameApi = new Hono<{ Bindings: Env }>();

gameApi.route("/", signApi);
gameApi.route("/", playerApi);