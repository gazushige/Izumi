import { Hono } from "hono";
import type { Env } from "../auth";
import { signApi } from "./accounts";
import { playerApi } from "./player";
import { userDataApi } from "./userdata-client";
import { serverDataApi } from "./userdata-server";

// 公開API (/api/v1)
export const clientApi = new Hono<{ Bindings: Env }>();
export const serverApi = new Hono<{ Bindings: Env }>();

clientApi.route("/", signApi);
clientApi.route("/", playerApi);
clientApi.route("/", userDataApi);

serverDataApi.basePath("/");
serverApi.route("/", serverDataApi);