import { redirect } from "next/navigation";
import { isDemoMode } from "@/lib/auth-mode";
import { getMe } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  if (await getMe()) redirect("/");
  redirect(isDemoMode() ? "/demo/sign-in" : "/login");
}
