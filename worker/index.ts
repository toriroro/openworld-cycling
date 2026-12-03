// Worker の入口。中身は site.ts（このモジュールはハンドラ以外を export できない）。
import { handle, type Env } from "./site.ts";

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env, Date.now());
  },
};
