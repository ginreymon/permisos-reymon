"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { crearClienteNavegador } from "@/lib/supabase/client";

// Pantalla de nueva contraseña. Se llega aquí desde el correo -> /auth/callback -> aquí,
// con una sesión ya establecida. Flujo estándar de Supabase Auth.
export default function ResetPassword() {
  const router = useRouter();
  const [supa] = useState(crearClienteNavegador);
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [err, setErr] = useState("");
  const [listoSesion, setListoSesion] = useState(false);
  const [sinSesion, setSinSesion] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    supa.auth.getSession().then(({ data }) => {
      setListoSesion(true);
      if (!data.session) setSinSesion(true);
    });
  }, [supa]);

  async function guardar() {
    if (nueva.length < 8) return setErr("La contraseña debe tener mínimo 8 caracteres.");
    if (nueva !== confirmar) return setErr("Las contraseñas no coinciden.");
    setErr(""); setGuardando(true);
    const { error } = await supa.auth.updateUser({ password: nueva });
    if (error) { setGuardando(false); return setErr("No se pudo cambiar la contraseña. Pide un enlace nuevo."); }
    await supa.auth.signOut();
    router.replace("/?ok=password");
  }

  return (
    <>
      <div className="header"><span className="titulo">Permisos · REYMON</span></div>
      <div className="marco">
        <section className="paso on">
          <div className="card">
            <div className="card-h">
              <span className="ico">🔑</span>
              <div><h3>Nueva contraseña</h3><p>Elige una contraseña de al menos 8 caracteres.</p></div>
            </div>

            {!listoSesion ? (
              <p className="tiempo-hint">Validando el enlace…</p>
            ) : sinSesion ? (
              <div className="nota n-red">
                <b>Enlace vencido o ya usado</b>
                Los enlaces son de un solo uso. Vuelve al inicio y pide uno nuevo.
              </div>
            ) : (
              <>
                <div className="campo">
                  <label className="label" htmlFor="rp-1">Nueva contraseña</label>
                  <input id="rp-1" type="password" autoComplete="new-password"
                    value={nueva} onChange={(e) => setNueva(e.target.value)} />
                </div>
                <div className="campo">
                  <label className="label" htmlFor="rp-2">Confirmar contraseña</label>
                  <input id="rp-2" type="password" autoComplete="new-password"
                    value={confirmar} onChange={(e) => setConfirmar(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && guardar()} />
                </div>
                <p className={`err ${err ? "on" : ""}`}>{err}</p>
                <button className="btn btn-xl" disabled={guardando} onClick={guardar}>
                  {guardando ? "Guardando…" : "Cambiar contraseña"}
                </button>
              </>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
