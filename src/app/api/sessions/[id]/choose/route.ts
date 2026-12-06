import { readJson, toErrorResponse } from "@/server/http/errors";
import { readOwnerId } from "@/server/sessions/owner";
import { chooseTurningPoint } from "@/server/sessions/service";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readJson(request);
    return Response.json(await chooseTurningPoint(await readOwnerId(), id, body));
  } catch (error) {
    return toErrorResponse(error);
  }
}
