import { cookies } from "next/headers";
import { z } from "zod";

export const OWNER_COOKIE = "era_owner";
const ONE_YEAR_SECONDS = 31_536_000;

const ownerIdSchema = z.uuid();

/** A value that is not a UUID identifies no owner. */
export function parseOwnerId(value: string | undefined): string | null {
  const result = ownerIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function ownerCookieOptions(requestUrl: string) {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    secure: new URL(requestUrl).protocol === "https:",
  } as const;
}

export const issueOwnerId = (): string => crypto.randomUUID();

export async function readOwnerId(): Promise<string | null> {
  return parseOwnerId((await cookies()).get(OWNER_COOKIE)?.value);
}

export async function setOwnerCookie(ownerId: string, requestUrl: string): Promise<void> {
  (await cookies()).set(OWNER_COOKIE, ownerId, ownerCookieOptions(requestUrl));
}
