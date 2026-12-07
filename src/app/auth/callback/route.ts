import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";

// Callback de Supabase Auth (recuperación de contraseña y enlaces de sesión).
// Canjea el `code` del correo por una sesión y redirige a `next` (p. ej. /reset-password).
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";

  if (!code) {
    console.error("[auth/callback] sin code", request.url);
    return NextResponse.redirect(`${origin}/?e=nocode`);
  }

  const supa = await crearClienteServidor();
  const { error } = await supa.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("[auth/callback] canje falló", request.url, error);
    return NextResponse.redirect(`${origin}/?e=${encodeURIComponent(error.message)}`);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
