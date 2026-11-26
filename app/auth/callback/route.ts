import { NextResponse, type NextRequest } from "next/server";
import { hasSupabaseConfiguration } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function safeNextPath(value: string | null) {
  if (value?.startsWith("/")) {
    const base = new URL("https://local.invalid");
    const target = new URL(value, base);
    if (target.origin === base.origin) {
      return `${target.pathname}${target.search}${target.hash}`;
    }
  }
  return "/";
}

export async function GET(request: NextRequest) {
  if (!hasSupabaseConfiguration()) {
    return NextResponse.redirect(new URL("/login?error=configuration", request.url));
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(new URL("/login?error=auth-callback", request.url));
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL("/login?error=auth-callback", request.url));
  }

  return NextResponse.redirect(
    new URL(
      safeNextPath(request.nextUrl.searchParams.get("next")),
      request.url,
    ),
  );
}
