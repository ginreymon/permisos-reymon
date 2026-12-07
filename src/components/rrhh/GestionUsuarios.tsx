"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  verificarCorreo, crearStaff, listarStaff, cambiarActivo,
  buscarEmpleados, listarColaboradoresAsignados, guardarColaboradores,
  type StaffVista, type EmpleadoRef,
} from "@/app/actions/usuarios";

const AZUL = "#1e3a8a";

// Rol → etiqueta y colores de la píldora (coherente con el mockup del portal).
const ROL_META: Record<string, { txt: string; bg: string; fg: string }> = {
  coordinador: { txt: "Coordinador", bg: "#dbeafe", fg: "#1e3a8a" },
  rrhh: { txt: "Talento humano", bg: "#ede9fe", fg: "#5b21b6" },
  porteria: { txt: "Portería", bg: "#f1f5f9", fg: "#334155" },
};
const rolTxt = (r: string) => ROL_META[r]?.txt ?? r;
const iniciales = (nombre: string) =>
  nombre.trim().split(/\s+/).slice(0, 2).map((p) => p[0] ?? "").join("").toUpperCase();

type Filtro = "todos" | "coordinador" | "rrhh" | "porteria";
const FILTROS: { id: Filtro; txt: string }[] = [
  { id: "todos", txt: "Todos" },
  { id: "coordinador", txt: "Coordinador" },
  { id: "rrhh", txt: "Talento humano" },
  { id: "porteria", txt: "Portería" },
];

// Módulo de Talento Humano: crear/activar cuentas del staff sobre la base de usuarios
// compartida de REYMON y administrar quién aprueba y a quién.
export default function GestionUsuarios() {
  const [pending, start] = useTransition();
  const [staff, setStaff] = useState<StaffVista[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [toast, setToast] = useState("");
  const toastT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [modal, setModal] = useState<StaffVista | null>(null);

  function avisar(msg: string) {
    setToast(msg);
    if (toastT.current) clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToast(""), 3400);
  }
  async function recargar() { setStaff(await listarStaff()); setCargando(false); }
  useEffect(() => {
    let vivo = true;
    (async () => { const s = await listarStaff(); if (vivo) { setStaff(s); setCargando(false); } })();
    return () => { vivo = false; };
  }, []);

  function alternarActivo(u: StaffVista) {
    start(async () => {
      const r = await cambiarActivo(u.userId, !u.activo);
      if (!r.ok) return avisar(r.error);
      await recargar();
    });
  }

  const cuenta = (k: Filtro) => staff.filter((u) => k === "todos" || u.rol === k).length;
  const aprueban = staff.filter((u) => u.puedeAprobar).length;

  const filtrado = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return staff.filter((u) => {
      if (filtro !== "todos" && u.rol !== filtro) return false;
      if (!q) return true;
      return [u.nombre, u.email, u.cargo, u.centroCosto, rolTxt(u.rol)].join(" ").toLowerCase().includes(q);
    });
  }, [staff, busqueda, filtro]);

  return (
    <main>
      <div style={{ maxWidth: 1200, margin: "0 auto", display: "grid", gap: 16 }}>
        <CrearUsuario onCreada={(msg) => { avisar(msg); recargar(); }} />

        {/* ── TABLA ── */}
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 16, boxShadow: "0 1px 2px rgb(0 0 0 / .05)", color: "#1e293b" }}>

          {/* Cabecera: título + conteo, filtro por rol, buscador */}
          <div style={{ display: "flex", alignItems: "center", gap: "12px 20px", flexWrap: "wrap", padding: "18px 24px", borderBottom: "1px solid #e5e7eb" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: "1 1 220px" }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#0f172a", letterSpacing: "-.01em" }}>Usuarios del portal</h2>
              <span style={{ fontSize: 13, color: "#64748b" }}>{staff.length} usuarios · {aprueban} aprueban permisos</span>
            </div>
            <div role="group" aria-label="Filtrar por rol" style={{ display: "inline-flex", background: "#f1f5f9", borderRadius: 10, padding: 3, gap: 2, flexWrap: "wrap" }}>
              {FILTROS.map((f) => {
                const on = filtro === f.id;
                return (
                  <button key={f.id} type="button" aria-pressed={on} onClick={() => setFiltro(f.id)}
                    style={{ height: 34, padding: "0 12px", border: "none", borderRadius: 8, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap", ...(on ? { background: "#fff", color: "#0f172a", fontWeight: 700, boxShadow: "0 1px 2px rgb(0 0 0 / .1)" } : { background: "transparent", color: "#475569", fontWeight: 600 }) }}>
                    {f.txt} {cuenta(f.id)}
                  </button>
                );
              })}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #e5e7eb", background: "#f8fafc", borderRadius: 10, padding: "0 12px", height: 40, flex: "0 1 280px", minWidth: 200 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input type="search" aria-label="Buscar usuario" placeholder="Nombre o correo" value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                style={{ flex: 1, border: "none", background: "transparent", fontSize: 13, fontWeight: 500, color: "#0f172a", outline: "none", minWidth: 0 }} />
            </div>
          </div>

          {cargando ? (
            <p style={{ padding: "32px 24px", margin: 0, fontSize: 13, color: "#64748b" }}>Cargando…</p>
          ) : filtrado.length === 0 ? (
            <p style={{ padding: "32px 24px", margin: 0, fontSize: 13, color: "#64748b" }}>Sin usuarios.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860 }}>
                <thead>
                  <tr style={{ background: "#f8fafc" }}>
                    {["Usuario", "Cargo y centro", "Rol", "Aprueba permisos de"].map((h, i) => (
                      <th key={h} scope="col" style={{ textAlign: "left", padding: i === 0 ? "10px 24px" : "10px 16px", fontSize: 11, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "#64748b" }}>{h}</th>
                    ))}
                    <th scope="col" style={{ padding: "10px 24px" }}><span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filtrado.map((u) => {
                    const meta = ROL_META[u.rol];
                    const aplica = u.rol !== "porteria";
                    const n = u.nColaboradores;
                    return (
                      <tr key={u.userId} style={{ borderTop: "1px solid #f1f5f9", ...(u.activo ? null : { opacity: 0.55 }) }}>
                        {/* Usuario */}
                        <td style={{ padding: "12px 24px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <span style={{ width: 36, height: 36, borderRadius: 9999, background: "#eff6ff", color: AZUL, fontWeight: 800, fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{iniciales(u.nombre)}</span>
                            <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                              <span style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{u.nombre}</span>
                              <span style={{ fontSize: 12, color: "#64748b" }}>{u.email}</span>
                            </div>
                          </div>
                        </td>
                        {/* Cargo y centro */}
                        <td style={{ padding: "12px 16px" }}>
                          <div style={{ display: "flex", flexDirection: "column" }}>
                            <span style={{ fontSize: 13, fontWeight: 600, color: "#334155" }}>{u.cargo || "—"}</span>
                            <span style={{ fontSize: 12, color: "#64748b" }}>{u.centroCosto || "—"}</span>
                          </div>
                        </td>
                        {/* Rol */}
                        <td style={{ padding: "12px 16px" }}>
                          <span style={{ display: "inline-block", fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 9999, whiteSpace: "nowrap", background: meta?.bg ?? "#f1f5f9", color: meta?.fg ?? "#334155" }}>{rolTxt(u.rol)}</span>
                        </td>
                        {/* Aprueba permisos de */}
                        <td style={{ padding: "12px 16px" }}>
                          {aplica ? (
                            <button type="button" onClick={() => setModal(u)}
                              style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 36, padding: "0 12px", border: "1px solid #bfdbfe", background: "#eff6ff", borderRadius: 9999, fontSize: 13, fontWeight: 700, color: AZUL, cursor: "pointer", whiteSpace: "nowrap" }}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={AZUL} strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.9.7 3 2.4 3 5.2" /></svg>
                              {n === 0 ? "Asignar colaboradores" : `${n} ${n === 1 ? "colaborador" : "colaboradores"}`}
                            </button>
                          ) : (
                            <span style={{ fontSize: 13, color: "#94a3b8" }}>No aplica para portería</span>
                          )}
                        </td>
                        {/* Acciones */}
                        <td style={{ padding: "12px 24px", textAlign: "right" }}>
                          <button type="button" disabled={pending} onClick={() => alternarActivo(u)}
                            aria-label={`${u.activo ? "Desactivar" : "Activar"} a ${u.nombre}`}
                            style={{ height: 36, padding: "0 12px", border: "1px solid transparent", background: "transparent", borderRadius: 8, fontSize: 12, fontWeight: 600, color: u.activo ? "#b91c1c" : AZUL, cursor: pending ? "default" : "pointer" }}>
                            {u.activo ? "Desactivar" : "Activar"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modal && (
        <ModalColaboradores usuario={modal} onCerrar={() => setModal(null)}
          onGuardado={() => { setModal(null); recargar(); avisar("Colaboradores actualizados."); }} />
      )}

      <div className={`toast ${toast ? "ver" : ""}`}>{toast}</div>
    </main>
  );
}

// ── Crear usuario · diseño "Acceso" (paso 1 correo + paso 2 rol) ───────────────
type Rol4 = "colaborador" | "coordinador" | "porteria" | "rrhh";
type EstadoCorreo = "vacio" | "error" | "existente" | "nueva";

const ROLES: { id: Rol4; nombre: string; desc: string }[] = [
  { id: "coordinador", nombre: "Coordinador", desc: "Ve los permisos de su área y los aprueba." },
  { id: "porteria", nombre: "Portería", desc: "Registra la hora real de salida y regreso." },
  { id: "rrhh", nombre: "Talento humano", desc: "Ve todo, clasifica y exporta a nómina." },
];
const inputBase: React.CSSProperties = {
  minHeight: 48, borderRadius: 12, padding: "0 14px", fontSize: 14, fontWeight: 600,
  color: "#0f172a", outline: "none", background: "#f8fafc", border: "1px solid #e5e7eb", width: "100%", boxSizing: "border-box",
};

function CrearUsuario({ onCreada }: { onCreada: (msg: string) => void }) {
  const [pending, start] = useTransition();
  const [abierto, setAbierto] = useState(false);

  const [fase, setFase] = useState<"correo" | "datos">("correo");
  const [correo, setCorreo] = useState("");
  const [estado, setEstado] = useState<EstadoCorreo>("vacio");
  const [emp, setEmp] = useState<EmpleadoRef | null>(null);
  const [empQ, setEmpQ] = useState("");
  const [empRes, setEmpRes] = useState<EmpleadoRef[]>([]);
  const [buscandoEmp, setBuscandoEmp] = useState(false);
  const [rol, setRol] = useState<Rol4>("coordinador");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");

  const existe = estado === "existente";
  const esNueva = estado === "nueva";
  const aprueba = rol === "coordinador" || rol === "rrhh";

  function reset() {
    setFase("correo"); setCorreo(""); setEstado("vacio"); setEmp(null);
    setEmpQ(""); setEmpRes([]); setRol("coordinador"); setPassword(""); setErr("");
  }
  function cambiarCorreo() {
    setFase("correo"); setEstado("vacio"); setEmp(null); setEmpQ(""); setEmpRes([]); setErr("");
  }

  // Búsqueda de empleado por nombre/cédula (manual) cuando no hay empleado elegido.
  useEffect(() => {
    if (fase !== "datos" || emp) return;
    const term = empQ.trim();
    const t = setTimeout(async () => {
      if (term.length < 2) { setEmpRes([]); setBuscandoEmp(false); return; }
      setBuscandoEmp(true);
      const r = await buscarEmpleados(term);
      setEmpRes(r); setBuscandoEmp(false);
    }, term.length < 2 ? 0 : 300);
    return () => clearTimeout(t);
  }, [empQ, fase, emp]);

  function verificar() {
    const v = correo.trim().toLowerCase();
    setErr("");
    if (!/^[^\s@]+@reymon\.com\.co$/.test(v)) { setEstado("error"); return; }
    start(async () => {
      const r = await verificarCorreo(v);
      if (!r.ok) { setEstado("error"); setErr(r.error); return; }
      if (r.info.existe) {
        setEstado("existente");
        setEmp(r.info.empleadoAuto);
      } else {
        setEstado("nueva"); setEmp(null);
      }
      setFase("datos");
    });
  }

  function crear() {
    if (rol === "colaborador") return setErr("Los colaboradores no necesitan cuenta; piden permiso con su cédula.");
    if (!emp) return setErr("Selecciona al empleado desde Siesa.");
    if (esNueva && password.length < 8) return setErr("La contraseña debe tener mínimo 8 caracteres.");
    setErr("");
    const fd = new FormData();
    fd.set("email", correo.trim().toLowerCase()); fd.set("rol", rol); fd.set("documento", emp.documento);
    if (esNueva) fd.set("password", password);
    start(async () => {
      const r = await crearStaff(fd);
      if (!r.ok) return setErr(r.error);
      onCreada(r.yaExistia
        ? "Correo ya existía en REYMON: le dimos acceso a Permisos."
        : "Cuenta creada. Ya puede entrar con su correo y contraseña.");
      reset();
    });
  }

  const rolDef = ROLES.find((x) => x.id === rol) ?? ROLES[0];
  const nombreRol = rolDef.nombre;
  const inicialesEmp = emp ? emp.nombre.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase() : "?";
  const bloqueado = pending || rol === "colaborador" || !emp || (esNueva && password.length < 8);
  const resumen = !emp
    ? "Verifica el correo y selecciona al empleado para continuar."
    : esNueva
      ? `Se creará la cuenta de ${emp.nombre} con ${correo.trim().toLowerCase()} como ${nombreRol.toLowerCase()}.`
      : `${emp.nombre} entrará con ${correo.trim().toLowerCase()} como ${nombreRol.toLowerCase()}.`;

  const descRol = rolDef.desc;
  const ayudaRol = rol === "colaborador"
    ? "Los colaboradores no necesitan cuenta; piden permiso con su cédula."
    : descRol + (aprueba
      ? ` Aprobará las solicitudes de los colaboradores que le asignes${emp ? ` (por defecto, los de ${emp.centroCosto})` : ""}.`
      : "");

  const MSG: Record<EstadoCorreo, { t: string; c: string }> = {
    vacio: { t: "Debe terminar en @reymon.com.co.", c: "#64748b" },
    error: { t: err || "Ese correo no es de la empresa. Debe terminar en @reymon.com.co.", c: "#b91c1c" },
    existente: { t: "✓ Cuenta existente · entrará con su contraseña de siempre.", c: "#047857" },
    nueva: { t: "Correo nuevo · aún no tiene cuenta; defínele una contraseña temporal.", c: AZUL },
  };

  return (
    <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 16, boxShadow: "0 1px 2px rgb(0 0 0 / .05)", color: "#1e293b" }}>
      {/* Cabecera plegable */}
      <button type="button" aria-expanded={abierto} onClick={() => setAbierto((a) => !a)}
        style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "18px 24px", minHeight: 72, background: "#fff", border: "none", borderRadius: 16, cursor: "pointer", textAlign: "left" }}>
        <span style={{ width: 40, height: 40, borderRadius: 12, background: "#eff6ff", display: "flex", alignItems: "center", justifyContent: "center", flex: "none", fontSize: 20 }}>🔐</span>
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", letterSpacing: "-.01em" }}>Acceso</span>
          <span style={{ fontSize: 13, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {abierto ? "Activa un correo de la empresa en la app y define qué puede hacer." : resumen}
          </span>
        </span>
        <span style={{ transition: "transform .2s", transform: abierto ? "rotate(180deg)" : "none", color: "#475569" }}>▾</span>
      </button>

      {abierto && (
        <div style={{ borderTop: "1px solid #e5e7eb", padding: "0 24px" }}>

          {/* ── Paso 1 · Correo y persona ── */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px 24px", padding: "20px 0", borderBottom: "1px solid #f1f5f9" }}>
            <Gutter n={1} activo label="Correo y persona" />
            <div style={{ flex: "1 1 600px", minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>

              {/* Correo */}
              {fase === "correo" ? (
                <>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input type="email" autoComplete="off" placeholder="cargo@reymon.com.co" value={correo}
                      onChange={(e) => { setCorreo(e.target.value); setEstado("vacio"); setErr(""); }}
                      onKeyDown={(e) => e.key === "Enter" && verificar()}
                      style={{ ...inputBase, height: 44, minHeight: 44, flex: "1 1 260px", border: `1px solid ${estado === "error" ? "#dc2626" : "#e5e7eb"}` }} />
                    <button type="button" onClick={verificar} disabled={pending}
                      style={{ height: 44, padding: "0 18px", border: "none", background: AZUL, borderRadius: 10, fontSize: 13, fontWeight: 700, color: "#fff", cursor: "pointer", flex: "none" }}>
                      {pending ? "…" : "Verificar"}
                    </button>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 600, color: MSG[estado].c }}>{MSG[estado].t}</span>
                </>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: "12px 16px", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "0 1 420px", minWidth: 260, border: `1px solid ${existe ? "#059669" : AZUL}`, background: "#f8fafc", borderRadius: 10, padding: "0 6px 0 12px", height: 44 }}>
                    <input type="email" value={correo} readOnly style={{ flex: 1, border: "none", background: "transparent", fontSize: 14, fontWeight: 600, color: "#0f172a", outline: "none", minWidth: 0 }} />
                    <button type="button" onClick={cambiarCorreo} style={{ padding: "6px 10px", borderRadius: 8, fontSize: 12, fontWeight: 700, color: AZUL, background: "none", border: "none", cursor: "pointer" }}>Cambiar</button>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 600, color: MSG[estado].c }}>{MSG[estado].t}</span>
                </div>
              )}

              {/* Correo nuevo · contraseña temporal */}
              {fase === "datos" && esNueva && (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "10px 16px" }}>
                  <div style={{ flex: "1 1 240px", display: "flex", flexDirection: "column", gap: 4 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "#0f172a" }} htmlFor="cu-pass">Contraseña temporal · mínimo 8 caracteres</label>
                    <input id="cu-pass" type="text" autoComplete="off" placeholder="Ej. Reymon2026*" value={password}
                      onChange={(e) => setPassword(e.target.value)} style={{ ...inputBase, height: 44, minHeight: 44 }} />
                  </div>
                  <span style={{ flex: "1 1 240px", fontSize: 12, color: "#64748b", lineHeight: 1.45 }}>Se crea la cuenta con esta clave; la persona la cambia luego desde «¿Olvidaste tu contraseña?».</span>
                </div>
              )}

              {/* Empleado · tarjeta inline si hay empleado; buscador si no */}
              {fase === "datos" && (emp ? (
                <div style={{ display: "inline-flex", alignSelf: "flex-start", maxWidth: "100%", alignItems: "center", flexWrap: "wrap", gap: "12px 24px", background: "#f8fafc", border: "1px solid #e5e7eb", borderRadius: 12, padding: "12px 16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "0 1 auto", minWidth: 0 }}>
                    <span style={{ width: 40, height: 40, borderRadius: 9999, background: AZUL, color: "#fff", fontWeight: 800, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{inicialesEmp}</span>
                    <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                      <span style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>{emp.nombre}</span>
                    </div>
                  </div>
                  <dl style={{ margin: 0, display: "flex", flexWrap: "wrap", gap: "8px 28px", fontSize: 13 }}>
                    <div><dt style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Cargo</dt><dd style={{ margin: 0, fontWeight: 700, color: "#0f172a" }}>{emp.cargo}</dd></div>
                    <div><dt style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Centro</dt><dd style={{ margin: 0, fontWeight: 700, color: "#0f172a" }}>{emp.centroCosto}</dd></div>
                  </dl>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 520 }}>
                  <input type="text" autoComplete="off" placeholder="Busca al empleado por nombre o cédula…" value={empQ}
                    onChange={(e) => setEmpQ(e.target.value)} style={{ ...inputBase, height: 44, minHeight: 44 }} />
                  {empQ.trim().length >= 2 && (
                    <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, overflow: "hidden", maxHeight: 240, overflowY: "auto" }}>
                      {buscandoEmp ? (
                        <p style={{ padding: "10px 14px", margin: 0, fontSize: 13, color: "#64748b" }}>Buscando…</p>
                      ) : empRes.length === 0 ? (
                        <p style={{ padding: "10px 14px", margin: 0, fontSize: 13, color: "#64748b" }}>Sin resultados.</p>
                      ) : empRes.map((e) => (
                        <button key={e.documento} type="button"
                          onClick={() => { setEmp(e); setEmpQ(""); setEmpRes([]); }}
                          style={{ width: "100%", textAlign: "left", display: "flex", flexDirection: "column", gap: 2, padding: "10px 14px", background: "#fff", border: "none", borderBottom: "1px solid #f1f5f9", cursor: "pointer" }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{e.nombre}</span>
                          <span style={{ fontSize: 12, color: "#64748b" }}>{e.cargo} · {e.centroCosto} · C.C. {e.documento}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* ── Paso 2 · Rol en la app ── */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px 24px", padding: "20px 0", borderBottom: "1px solid #f1f5f9" }}>
            <Gutter n={2} activo={fase === "datos"} label="Rol en la app" />
            <div style={{ flex: "1 1 600px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8, opacity: fase === "datos" ? 1 : 0.5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px 20px", flexWrap: "wrap" }}>
                <div role="radiogroup" aria-label="Rol" style={{ display: "inline-flex", background: "#f1f5f9", borderRadius: 10, padding: 3, gap: 2, flexWrap: "wrap" }}>
                  {ROLES.map((r) => {
                    const on = r.id === rol;
                    return (
                      <button key={r.id} type="button" role="radio" aria-checked={on} disabled={fase !== "datos"}
                        onClick={() => setRol(r.id)}
                        style={{ height: 38, padding: "0 16px", border: "none", borderRadius: 8, fontSize: 13, whiteSpace: "nowrap", cursor: fase === "datos" ? "pointer" : "default", ...(on ? { background: AZUL, color: "#fff", fontWeight: 700, boxShadow: "0 1px 2px rgb(0 0 0 / .1)" } : { background: "transparent", color: "#334155", fontWeight: 600 }) }}>
                        {r.nombre}
                      </button>
                    );
                  })}
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: rol === "colaborador" ? "#b91c1c" : "#64748b", lineHeight: 1.5 }}>{ayudaRol}</p>
            </div>
          </div>

          {/* ── Paso 3 · Activar ── */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "20px 0", flexWrap: "wrap" }}>
            {err && <span style={{ fontSize: 13, fontWeight: 600, color: "#b91c1c" }}>{err}</span>}
            <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
              <button type="button" onClick={reset}
                style={{ height: 44, padding: "0 20px", border: "1px solid #e5e7eb", background: "#fff", borderRadius: 10, fontSize: 14, fontWeight: 600, color: "#334155", cursor: "pointer" }}>Cancelar</button>
              <button type="button" disabled={bloqueado || fase !== "datos"} onClick={crear}
                style={{ height: 44, padding: "0 24px", border: "none", borderRadius: 10, fontSize: 14, fontWeight: 700, color: "#fff", background: (bloqueado || fase !== "datos") ? "#94a3b8" : AZUL, cursor: (bloqueado || fase !== "datos") ? "not-allowed" : "pointer" }}>
                {pending ? "Procesando…" : existe ? "Activar acceso" : "Crear cuenta y activar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Paso({ n, activo, children }: { n: number; activo: boolean; children: React.ReactNode }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
      <span style={{ width: 22, height: 22, borderRadius: 9999, background: activo ? "#1e3a8a" : "#cbd5e1", color: "#fff", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{n}</span>
      {children}
    </span>
  );
}

// Columna-etiqueta de cada paso (badge numerado + título), 170px a la izquierda.
function Gutter({ n, activo, label }: { n: number; activo: boolean; label: string }) {
  return (
    <div style={{ flex: "0 0 170px", display: "flex", alignItems: "center", minHeight: 44 }}>
      <Paso n={n} activo={activo}>{label}</Paso>
    </div>
  );
}

// ── Modal: asignar colaboradores a un aprobador ───────────────────────────────
// Diseño del portal: buscar → Agregar, lista de asignados con badge "Nuevo",
// resumen de cambios y Guardar deshabilitado si no hay cambios.
function ModalColaboradores({ usuario, onCerrar, onGuardado }: {
  usuario: StaffVista; onCerrar: () => void; onGuardado: () => void;
}) {
  const [pending, start] = useTransition();
  const [orig, setOrig] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Map<string, EmpleadoRef>>(new Map());
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<EmpleadoRef[]>([]);
  const [cargando, setCargando] = useState(true);
  const [buscando, setBuscando] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const asignados = await listarColaboradoresAsignados(usuario.userId);
      if (!vivo) return;
      setSel(new Map(asignados.map((e) => [e.documento, e])));
      setOrig(new Set(asignados.map((e) => e.documento)));
      setCargando(false);
    })();
    return () => { vivo = false; };
  }, [usuario.userId]);

  useEffect(() => {
    const term = q.trim();
    const t = setTimeout(async () => {
      if (term.length < 2) { setResultados([]); setBuscando(false); return; }
      setBuscando(true);
      const r = await buscarEmpleados(term);
      setResultados(r); setBuscando(false);
    }, term.length < 2 ? 0 : 300);
    return () => clearTimeout(t);
  }, [q]);

  function agregar(e: EmpleadoRef) {
    setSel((prev) => new Map(prev).set(e.documento, e));
  }
  function quitar(doc: string) {
    setSel((prev) => { const m = new Map(prev); m.delete(doc); return m; });
  }
  function guardar() {
    start(async () => {
      const r = await guardarColaboradores(usuario.userId, [...sel.keys()]);
      if (r.ok) onGuardado();
    });
  }

  const asignados = [...sel.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  const mas = [...sel.keys()].filter((d) => !orig.has(d)).length;
  const menos = [...orig].filter((d) => !sel.has(d)).length;
  const sinCambios = mas === 0 && menos === 0;
  const cambiosTxt = cargando ? "" : sinCambios ? "Sin cambios"
    : [mas ? `+${mas} agregado${mas > 1 ? "s" : ""}` : "", menos ? `−${menos} quitado${menos > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ");

  return (
    <div onClick={onCerrar}
      style={{ position: "fixed", inset: 0, background: "rgb(15 23 42 / .45)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "72px 16px", boxSizing: "border-box", zIndex: 50 }}>
      <div role="dialog" aria-modal="true" aria-label="Colaboradores que aprueba" onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 620, background: "#fff", borderRadius: 16, boxShadow: "0 20px 40px -12px rgb(0 0 0 / .35)", display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 144px)" }}>

        {/* Cabecera */}
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "20px 24px 16px", borderBottom: "1px solid #f1f5f9" }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: "#0f172a" }}>Colaboradores que aprueba</h3>
            <span style={{ fontSize: 13, color: "#475569" }}>{usuario.nombre} · {rolTxt(usuario.rol)}</span>
          </div>
          <button type="button" aria-label="Cerrar" onClick={onCerrar}
            style={{ width: 36, height: 36, border: "none", background: "transparent", borderRadius: 8, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#475569" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        {/* Cuerpo */}
        <div style={{ padding: "16px 24px", display: "flex", flexDirection: "column", gap: 14, overflowY: "auto" }}>

          {/* Buscar / agregar */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6, position: "relative" }}>
            <label htmlFor="mc-q" style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Agregar colaborador</label>
            <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #e5e7eb", background: "#f8fafc", borderRadius: 10, padding: "0 12px", height: 44 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input id="mc-q" type="search" autoComplete="off" placeholder="Cédula o nombre de un empleado activo, de cualquier centro"
                value={q} onChange={(e) => setQ(e.target.value)}
                style={{ flex: 1, border: "none", background: "transparent", fontSize: 14, fontWeight: 500, color: "#0f172a", outline: "none", minWidth: 0 }} />
            </div>
            {q.trim().length >= 2 && (
              <div style={{ border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden" }}>
                {buscando ? (
                  <p style={{ margin: 0, padding: "10px 12px", fontSize: 13, color: "#64748b" }}>Buscando…</p>
                ) : resultados.length === 0 ? (
                  <p style={{ margin: 0, padding: "10px 12px", fontSize: 13, color: "#64748b" }}>Sin resultados.</p>
                ) : resultados.map((e) => {
                  const ya = sel.has(e.documento);
                  return (
                    <div key={e.documento} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 12px", borderTop: "1px solid #f1f5f9" }}>
                      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>{e.nombre}</span>
                        <span style={{ fontSize: 12, color: "#64748b" }}>C.C. {e.documento}{e.centroCosto ? ` · ${e.centroCosto}` : ""}</span>
                      </div>
                      {ya ? (
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#047857" }}>Ya asignado</span>
                      ) : (
                        <button type="button" onClick={() => agregar(e)}
                          style={{ height: 36, padding: "0 14px", border: `1px solid ${AZUL}`, background: "#fff", borderRadius: 8, fontSize: 12, fontWeight: 700, color: AZUL, cursor: "pointer" }}>Agregar</button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Asignados */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Asignados ({asignados.length})</span>
              <span style={{ fontSize: 12, color: "#64748b" }}>Precargados de su centro al crear el usuario</span>
            </div>
            {cargando ? (
              <p style={{ margin: 0, padding: 16, fontSize: 13, color: "#64748b", textAlign: "center" }}>Cargando asignados…</p>
            ) : asignados.length === 0 ? (
              <p style={{ margin: 0, padding: 16, border: "1px dashed #cbd5e1", borderRadius: 10, fontSize: 13, color: "#64748b", textAlign: "center" }}>Todavía no aprueba a nadie. Busca arriba para agregar colaboradores.</p>
            ) : (
              <div style={{ border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden" }}>
                {asignados.map((a) => {
                  const nuevo = !orig.has(a.documento);
                  return (
                    <div key={a.documento} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 8px 8px 12px", borderTop: "1px solid #f1f5f9", ...(nuevo ? { background: "#f8fbff" } : null) }}>
                      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>{a.nombre}</span>
                        <span style={{ fontSize: 12, color: "#64748b" }}>C.C. {a.documento}{a.centroCosto ? ` · ${a.centroCosto}` : ""}</span>
                      </div>
                      {nuevo && <span style={{ fontSize: 11, fontWeight: 700, color: AZUL, background: "#dbeafe", borderRadius: 9999, padding: "2px 8px" }}>Nuevo</span>}
                      <button type="button" onClick={() => quitar(a.documento)} aria-label={`Quitar a ${a.nombre}`}
                        style={{ height: 36, padding: "0 12px", border: "none", background: "transparent", borderRadius: 8, fontSize: 12, fontWeight: 600, color: "#b91c1c", cursor: "pointer" }}>Quitar</button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Pie */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, padding: "14px 24px", borderTop: "1px solid #f1f5f9" }}>
          <span style={{ flex: 1, fontSize: 12, color: "#64748b" }}>{cambiosTxt}</span>
          <button type="button" onClick={onCerrar}
            style={{ height: 44, padding: "0 18px", border: "1px solid #e5e7eb", background: "#fff", borderRadius: 10, fontSize: 13, fontWeight: 600, color: "#334155", cursor: "pointer" }}>Cancelar</button>
          <button type="button" onClick={guardar} disabled={sinCambios || pending}
            style={{ height: 44, padding: "0 20px", border: "none", borderRadius: 10, fontSize: 13, fontWeight: 700, color: "#fff", ...((sinCambios || pending) ? { background: "#94a3b8", cursor: "not-allowed" } : { background: AZUL, cursor: "pointer" }) }}>
            {pending ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      </div>
    </div>
  );
}
