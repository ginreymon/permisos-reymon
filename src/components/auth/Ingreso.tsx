"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ingresar } from "@/app/actions/auth";

// Landing unificado: un solo enlace principal. El staff ingresa con correo/contraseña
// y se enruta a su bandeja; el colaborador pasa a solicitar su permiso con la cédula.
export default function Ingreso() {
  const router = useRouter();
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [verClave, setVerClave] = useState(false);
  const [errLogin, setErrLogin] = useState("");
  const [pending, start] = useTransition();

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
            <p className={`err ${errLogin ? "on" : ""}`}>{errLogin}</p>
            <button className="btn btn-out btn-xl" disabled={pending} onClick={entrar}>
              {pending ? "Entrando…" : "Entrar"}
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
