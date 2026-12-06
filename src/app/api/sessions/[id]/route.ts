import { toErrorResponse } from "@/server/http/errors";
import { readOwnerId } from "@/server/sessions/owner";
import { getSession } from "@/server/sessions/service";

// Explicit params type: the global RouteContext helper depends on generated route types,
// which `tsc --noEmit` in `npm run verify` runs before `next build` creates them.
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    return Response.json(await getSession(await readOwnerId(), id));
  } catch (error) {
    return toErrorResponse(error);
  }
}
