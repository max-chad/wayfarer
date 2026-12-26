import { fail, ok, requireUser } from "@/lib/api";
import { duplicateTrip } from "@/lib/data/trips";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const newId = duplicateTrip(Number(id), auth.user.id);
  if (!newId) return fail("Trip not found", 404);
  return ok({ id: newId });
}
