// tienlen-deal: stateless Tiến Lên deal (see README.md). Secrets come from the function environment.
import { createHandler } from "./handler.ts";

Deno.serve(createHandler((name) => Deno.env.get(name)));
