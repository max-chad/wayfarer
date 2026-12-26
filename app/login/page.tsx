import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/AuthForm";
import { safeRedirect } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { DEMO_MODE } from "@/lib/data/billing";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const user = await getCurrentUser();
  const safeNext = safeRedirect(next);
  if (user) redirect(safeNext);
  return <AuthForm mode="login" next={safeNext} demoEnabled={DEMO_MODE} />;
}
