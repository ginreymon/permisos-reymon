"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ingresar } from "@/app/actions/auth";
import { crearClienteNavegador } from "@/lib/supabase/client";

// Landing unificado: un solo enlace principal. El staff ingresa con correo/contraseña
// y se enruta a su bandeja; el colaborador pasa a solicitar su permiso con la cédula.
export default function Ingreso() {
  const router = useRouter();
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [verClave, setVerClave] = useState(false);
  const [errLogin, setErrLogin] = useState("");
  const [pending, start] = useTransition();

  // Recuperación de contraseña (flujo estándar de Supabase Auth).
  const [recMode, setRecMode] = useState(false);
  const [recEmail, setRecEmail] = useState("");
  const [recMsg, setRecMsg] = useState("");
  const [recPend, setRecPend] = useState(false);
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    // Lectura única del parámetro de la URL tras volver de /reset-password.
    if (new URLSearchParams(window.location.search).get("ok") === "password") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lectura post-montaje de la URL, una sola vez
      setAviso("Tu contraseña se cambió. Ya puedes entrar.");
    }
  }, []);

  async function recuperar() {
    if (!recEmail.trim()) return setRecMsg("Escribe tu correo.");
    setRecPend(true);
    const supa = crearClienteNavegador();
    await supa.auth.resetPasswordForEmail(recEmail.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setRecPend(false);
    // Mensaje neutro, exista o no el correo.
    setRecMsg("Si el correo existe, te llegará un enlace para cambiar la contraseña.");
  }

  function entrar() {
    if (!correo.trim() || !clave) return setErrLogin("Escribe tu correo y contraseña.");
    setErrLogin("");
    const fd = new FormData();
    fd.set("correo", correo);
    fd.set("clave", clave);
    start(async () => {
      const r = await ingresar(fd);
      if (!r.ok) return setErrLogin(r.error);
      setClave("");
      router.push(r.destino);
    });
  }

  return (
    <>
      <div className="header"><span className="titulo">Permisos · REYMON</span></div>
      <div className="marco">
        <section className="paso on">
          <div className="card">
            <div className="card-h">
              <span className="ico">📝</span>
              <div><h3>¿Eres colaborador?</h3><p>Solicita tu permiso con tu cédula, sin cuenta.</p></div>
            </div>
            <Link className="btn btn-xl" href="/solicitar" style={{ textDecoration: "none" }}>
              Solicitar permiso
            </Link>
          </div>

          <div className="card">
            <div className="card-h">
              <span className="ico">🔒</span>
              <div><h3>Ingreso</h3><p>Coordinador, portería o RRHH. Usa el correo del cargo.</p></div>
            </div>
            <div className="campo">
              <label className="label" htmlFor="correo">Correo corporativo</label>
              <input id="correo" type="email" autoComplete="username" placeholder="cargo@empresa.com"
                value={correo} onChange={(e) => setCorreo(e.target.value)} />
            </div>
            <div className="campo">
              <label className="label" htmlFor="clave">Contraseña</label>
              <div style={{ position: "relative" }}>
                <input id="clave" type={verClave ? "text" : "password"} autoComplete="current-password"
                  value={clave} onChange={(e) => setClave(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && entrar()}
                  style={{ paddingRight: "2.5rem", width: "100%" }} />
                <button type="button" onClick={() => setVerClave((v) => !v)}
                  aria-label={verClave ? "Ocultar contraseña" : "Ver contraseña"}
                  title={verClave ? "Ocultar contraseña" : "Ver contraseña"}
                  style={{
                    position: "absolute", top: "50%", right: ".5rem", transform: "translateY(-50%)",
                    background: "none", border: "none", cursor: "pointer", padding: 4, lineHeight: 0,
                    color: "currentColor", display: "flex", alignItems: "center",
                  }}>
                  {verClave ? (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
            {aviso && <div className="nota n-ok" style={{ marginBottom: 12 }}><b>{aviso}</b></div>}
            <p className={`err ${errLogin ? "on" : ""}`}>{errLogin}</p>
            <button className="btn btn-out btn-xl" disabled={pending} onClick={entrar}>
              {pending ? "Entrando…" : "Entrar"}
            </button>

            {!recMode ? (
              <button type="button" className="ver" style={{ marginTop: 12 }}
                onClick={() => { setRecMode(true); setRecMsg(""); }}>
                ¿Olvidaste tu contraseña?
              </button>
            ) : (
              <div style={{ marginTop: 14 }}>
                <div className="campo">
                  <label className="label" htmlFor="rec-email">Correo para recuperar</label>
                  <input id="rec-email" type="email" autoComplete="username" placeholder="cargo@empresa.com"
                    value={recEmail} onChange={(e) => setRecEmail(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && recuperar()} />
                </div>
                {recMsg && <p className="tiempo-hint">{recMsg}</p>}
                <button className="btn btn-md" disabled={recPend} onClick={recuperar}>
                  {recPend ? "Enviando…" : "Enviar enlace"}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
