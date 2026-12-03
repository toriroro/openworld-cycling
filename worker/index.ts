// Worker の入口。中身は site.ts（このモジュールはハンドラと Durable Object の型だけを export する）。
import { handle, type Env } from "./site.ts";

export { TogetherRoom } from "./together-room.ts";

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env, Date.now());
  },
};
