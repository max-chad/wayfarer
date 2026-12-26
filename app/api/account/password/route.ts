import { z } from "zod";
import { fail, ok, parseJson, rateLimit, requireUser } from "@/lib/api";
import { createSession } from "@/lib/auth";
import { AccountError, changePassword } from "@/lib/data/account";

export async function POST(req: Request) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (!rateLimit(`password-change:${auth.user.id}`, 5)) return fail("Too many attempts — please wait a minute.", 429);
  const parsed = await parseJson(req, z.object({ current: z.string().min(1).max(200), next: z.string().min(8, "New password must be at least 8 characters").max(200) }));
  if ("error" in parsed) return parsed.error;
  try {
    changePassword(auth.user.id, parsed.data.current, parsed.data.next);
  } catch (e) {
    if (e instanceof AccountError) return fail(e.message, 401);
    throw e;
  }
  await createSession(auth.user.id);
  return ok({ ok: true });
}
