import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const origin = url.origin;
  const response = NextResponse.redirect(`${origin}/`);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!code || !supabaseUrl || !supabaseKey) return response;

  const cookieStore = await cookies();
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => {
        items.forEach(({ name, value, options }) => {
          const safeOptions = { ...options, sameSite: options?.sameSite ?? "lax", secure: url.protocol === "https:" };
          cookieStore.set(name, value, safeOptions);
          response.cookies.set(name, value, safeOptions);
        });
      },
    },
  });
  await supabase.auth.exchangeCodeForSession(code);
  return response;
}
