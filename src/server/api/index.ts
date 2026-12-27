import { Hono } from "hono";
import type { Env } from "../auth";
import { signApi } from "./accounts";
import { playerApi } from "./player";
import { userDataApi } from "./userdata-client";
import { serverDataApi } from "./userdata-server";
import { supportApi } from "./support";
import { titlePublicApi } from "./title";
import { gachaApi } from "./gacha";

// 公開API (/api/v1)
export const clientApi = new Hono<{ Bindings: Env }>();
export const serverApi = new Hono<{ Bindings: Env }>();

clientApi.route("/", signApi);
clientApi.route("/", titlePublicApi);
clientApi.route("/", playerApi);
clientApi.route("/", userDataApi);
clientApi.route("/", supportApi);
clientApi.route("/", gachaApi);

serverDataApi.basePath("/");
serverApi.route("/", serverDataApi);