import { readJson, toErrorResponse } from "@/server/http/errors";
import { issueOwnerId, readOwnerId, setOwnerCookie } from "@/server/sessions/owner";
import { createSession, listSessions } from "@/server/sessions/service";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const existingOwner = await readOwnerId();
    const ownerId = existingOwner ?? issueOwnerId();
    const story = await createSession(ownerId, body);
    if (!existingOwner) await setOwnerCookie(ownerId, request.url);
    return Response.json(story, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function GET() {
  try {
    return Response.json({ sessions: await listSessions(await readOwnerId()) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
