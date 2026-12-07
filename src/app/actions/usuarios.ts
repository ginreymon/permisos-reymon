"use server";

import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { soloDigitos } from "@/lib/colaborador/identidad";
import type { Database } from "@/lib/supabase/database.types";

// Gestión de cuentas del staff (coordinador/portería/RRHH) desde el módulo RRHH,
// sobre la base de usuarios compartida de REYMON.
//  - El login lo crea la Edge Function `user-admin` (create_login): exige ser LEAD de
//    la app 'permisos'. Correo en minúsculas; contraseña mín. 8; si el correo ya existe
//    en otra app, lo reutiliza ({ exists:true, user_id }) sin cambiar su contraseña.
//  - El perfil vive en permisos.usuarios. Los aprobadores se identifican por cédula:
//    nombre/cargo/centro salen del ERP (siesa) vía `documento`.
//  - `aprobador_colaborador` guarda a quién le pide permiso cada aprobador (por defecto,
//    su centro; editable por persona, incluso de varios centros).

const APP_KEY = "permisos";

type Rol = Database["permisos"]["Enums"]["rol_usuario"];

export interface EmpleadoRef {
  documento: string;
  nombre: string;
  centroCosto: string;
  cargo: string;
}
export interface StaffVista {
  userId: string;
  email: string;
  rol: Rol;
  nombre: string;
  cargo: string;
  centroCosto: string;
  documento: string | null;
  puedeAprobar: boolean;
  nColaboradores: number;
  activo: boolean;
}
type Resultado = { ok: true } | { ok: false; error: string };
type ResultadoCrear = { ok: true; userId: string; yaExistia: boolean } | { ok: false; error: string };

/** Valida sesión RRHH y devuelve el access_token para llamar a la Edge Function. */
async function sesionLeadRRHH() {
  const supa = await crearClienteServidor();
  const { data: { session } } = await supa.auth.getSession();
  if (!session?.user) return { ok: false as const, error: "Tu sesión expiró." };
  const { data: rol } = await supa.rpc("mi_rol");
  if (rol !== "rrhh") return { ok: false as const, error: "Solo Talento Humano puede gestionar cuentas." };
  return { ok: true as const, supa, token: session.access_token, user: session.user };
}

/** Lista de centros de costo del ERP (catálogo). */
export async function listarCentros(): Promise<string[]> {
  const supa = await crearClienteServidor();
  const { data } = await supa.rpc("centros_costo");
  return (data ?? []) as string[];
}

export interface VerificacionCorreo {
  existe: boolean;
  displayName: string | null;
  empleadoAuto: EmpleadoRef | null; // existe + display_name con 1 coincidencia exacta en siesa
}
/** Paso "Verificar correo": existencia en la base compartida y, si existe, auto-match
 *  por su nombre (display_name) contra siesa para preseleccionar al empleado. */
export async function verificarCorreo(email: string): Promise<{ ok: true; info: VerificacionCorreo } | { ok: false; error: string }> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return { ok: false, error: s.error };
  const correo = email.trim().toLowerCase();
  if (!correo) return { ok: false, error: "Escribe un correo." };
  if (!/^[^\s@]+@reymon\.com\.co$/.test(correo)) {
    return { ok: false, error: "El correo debe terminar en @reymon.com.co." };
  }
  const { data } = await s.supa.rpc("correo_info", { p_email: correo });
  const fila = Array.isArray(data) ? data[0] : null;
  const existe = fila?.existe === true;
  const displayName = fila?.display_name ?? null;

  let empleadoAuto: EmpleadoRef | null = null;
  if (existe && displayName && displayName.trim().length >= 2) {
    const { data: hits } = await s.supa.rpc("buscar_empleados", { p_q: displayName.trim() });
    const arr = (hits ?? []) as { documento: string; nombre: string; centro_costo: string; cargo: string }[];
    const exactos = arr.filter((e) => e.nombre.trim().toLowerCase() === displayName.trim().toLowerCase());
    if (exactos.length === 1) {
      const e = exactos[0];
      empleadoAuto = { documento: e.documento, nombre: e.nombre, centroCosto: e.centro_costo, cargo: e.cargo };
    }
  }
  return { ok: true, info: { existe, displayName, empleadoAuto } };
}

/** Busca un empleado activo por cédula (ERP) para autollenar nombre/cargo/centro. */
export async function buscarEmpleadoCedula(cedula: string): Promise<{ ok: true; empleado: EmpleadoRef } | { ok: false; error: string }> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return { ok: false, error: s.error };
  const doc = soloDigitos(cedula);
  if (!doc) return { ok: false, error: "Escribe la cédula." };
  const { data } = await s.supa.rpc("empleado_por_documento", { p_doc: doc });
  const fila = Array.isArray(data) ? data[0] : null;
  if (!fila) return { ok: false, error: "No encontramos un empleado activo con esa cédula." };
  return { ok: true, empleado: { documento: fila.documento, nombre: fila.nombre, centroCosto: fila.centro_costo, cargo: fila.cargo } };
}

/** Búsqueda de empleados activos para el modal de colaboradores. */
export async function buscarEmpleados(q: string): Promise<EmpleadoRef[]> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return [];
  const term = q.trim();
  if (term.length < 2) return [];
  const { data } = await s.supa.rpc("buscar_empleados", { p_q: term });
  return ((data ?? []) as { documento: string; nombre: string; centro_costo: string; cargo: string }[])
    .map((e) => ({ documento: e.documento, nombre: e.nombre, centroCosto: e.centro_costo, cargo: e.cargo }));
}

/** Cuentas de staff registradas, con datos del ERP y conteo de colaboradores. */
export async function listarStaff(): Promise<StaffVista[]> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return [];

  const admin = crearClienteAdmin();
  // Solo cuentas activas: las desactivadas se vuelven a activar desde «Acceso».
  const [{ data: perfiles }, { data: asignRaw }] = await Promise.all([
    admin.from("usuarios").select("user_id,rol,nombre_cargo,documento,puede_aprobar,activo").eq("activo", true),
    admin.from("aprobador_colaborador").select("aprobador_user_id"),
  ]);
  const conteo = new Map<string, number>();
  for (const a of asignRaw ?? []) conteo.set(a.aprobador_user_id, (conteo.get(a.aprobador_user_id) ?? 0) + 1);

  const filas = perfiles ?? [];
  const extras = await Promise.all(filas.map(async (p) => {
    const { data: userData } = await admin.auth.admin.getUserById(p.user_id);
    let nombre = p.nombre_cargo, cargo = "", centro = "";
    if (p.documento) {
      const { data: emp } = await admin.rpc("empleado_por_documento", { p_doc: p.documento });
      const fila = Array.isArray(emp) ? emp[0] : null;
      if (fila) { nombre = fila.nombre; cargo = fila.cargo; centro = fila.centro_costo; }
    }
    return { email: userData.user?.email ?? "", nombre, cargo, centro };
  }));

  return filas.map((p, i) => ({
    userId: p.user_id,
    email: extras[i].email,
    rol: p.rol as Rol,
    nombre: extras[i].nombre,
    cargo: extras[i].cargo,
    centroCosto: extras[i].centro,
    documento: p.documento,
    puedeAprobar: p.puede_aprobar,
    nColaboradores: conteo.get(p.user_id) ?? 0,
    activo: p.activo,
  })).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

const esquemaCrear = z.object({
  email: z.string().email("Correo inválido.").transform((e) => e.trim().toLowerCase()),
  password: z.string().optional(),
  rol: z.enum(["coordinador", "porteria", "rrhh"]),
  documento: z.string().min(1, "Falta la cédula."),
  puedeAprobar: z.coerce.boolean().optional(),
});

export async function crearStaff(formData: FormData): Promise<ResultadoCrear> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return { ok: false, error: s.error };

  const parsed = esquemaCrear.safeParse({
    email: formData.get("email"),
    password: formData.get("password") || undefined,
    rol: formData.get("rol"),
    documento: formData.get("documento"),
    puedeAprobar: formData.get("puedeAprobar") === "1",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const d = parsed.data;
  const documento = soloDigitos(d.documento);
  if (!documento) return { ok: false, error: "Cédula inválida." };

  // Empleado del ERP (autoridad de nombre/cargo/centro).
  const { data: empData } = await s.supa.rpc("empleado_por_documento", { p_doc: documento });
  const emp = Array.isArray(empData) ? empData[0] : null;
  if (!emp) return { ok: false, error: "No encontramos un empleado activo con esa cédula." };

  // ¿El correo ya existe? Decide si hace falta contraseña.
  const { data: existeData } = await s.supa.rpc("correo_existe", { p_email: d.email });
  const existe = existeData === true;
  const password = d.password && d.password.length >= 8
    ? d.password
    : `Rmn-${crypto.randomUUID()}`; // existente: se ignora; la persona conserva su clave
  if (!existe && (!d.password || d.password.length < 8)) {
    return { ok: false, error: "La contraseña debe tener mínimo 8 caracteres." };
  }

  // 1) Login en la base compartida.
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/user-admin`;
  let out: { user_id?: string; exists?: boolean; error?: string };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${s.token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      },
      body: JSON.stringify({
        action: "create_login", app_key: APP_KEY, email: d.email, password,
        user_metadata: { full_name: emp.nombre, display_name: emp.nombre },
      }),
    });
    out = await res.json();
    if (!res.ok || !out.user_id) {
      const map: Record<string, string> = {
        not_a_lead: "Tu cuenta no puede crear usuarios en esta app (no es lead).",
        weak_password: "La contraseña debe tener mínimo 8 caracteres.",
        rate_limited: "Demasiadas cuentas en poco tiempo. Espera un minuto.",
        invalid_token: "Tu sesión expiró. Vuelve a entrar.",
        missing_token: "Tu sesión expiró. Vuelve a entrar.",
      };
      const code = out.error ?? "";
      return { ok: false, error: `${map[code] ?? "No se pudo crear el login."} (código: ${code || "desconocido"})` };
    }
  } catch {
    return { ok: false, error: "No se pudo contactar el servicio de usuarios." };
  }
  const userId = out.user_id;

  // 2) Perfil en esta app. El rol decide quién aprueba: coordinador y RRHH aprueban
  //    (si tienen colaboradores asignados); portería nunca. `puede_aprobar` se DERIVA
  //    de la lista de colaboradores, no se marca a mano.
  const admin = crearClienteAdmin();
  const { error: errPerfil } = await admin.from("usuarios").upsert({
    user_id: userId, rol: d.rol, nombre_cargo: emp.nombre, documento, activo: true,
    puede_aprobar: false,
  });
  if (errPerfil) return { ok: false, error: "El login se creó, pero no se pudo guardar el perfil." };

  // 3) Centro y colaboradores por defecto. Coordinador y RRHH siembran por centro.
  await admin.from("coordinador_centros").delete().eq("user_id", userId);
  await admin.from("aprobador_colaborador").delete().eq("aprobador_user_id", userId);
  if (d.rol === "coordinador" || d.rol === "rrhh") {
    if (d.rol === "coordinador") {
      await admin.from("coordinador_centros").insert({ user_id: userId, centro_costo: emp.centro_costo });
    }
    // Siembra: colaboradores activos del mismo centro, menos uno mismo (editable luego).
    const { data: delCentro } = await s.supa.rpc("documentos_por_centro", { p_centro: emp.centro_costo });
    const docs = [...new Set((delCentro ?? []).map(String))].filter((doc) => doc && doc !== documento);
    if (docs.length) {
      await admin.from("aprobador_colaborador")
        .insert(docs.map((doc) => ({ aprobador_user_id: userId, documento: doc })));
    }
    // Aprueba si quedó con al menos un colaborador.
    await admin.from("usuarios").update({ puede_aprobar: docs.length > 0 }).eq("user_id", userId);
  }

  return { ok: true, userId, yaExistia: out.exists === true };
}

/** Activa/desactiva el acceso a ESTA app (no borra el login compartido). */
export async function cambiarActivo(userId: string, activo: boolean): Promise<Resultado> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return { ok: false, error: s.error };
  if (userId === s.user.id && !activo) return { ok: false, error: "No puedes desactivar tu propia cuenta." };
  const admin = crearClienteAdmin();
  const { error } = await admin.from("usuarios").update({ activo }).eq("user_id", userId);
  if (error) return { ok: false, error: "No se pudo actualizar la cuenta." };
  return { ok: true };
}

/** Marca/desmarca si el usuario puede aprobar permisos (columna Aprobación). */
export async function guardarAprobacion(userId: string, puede: boolean): Promise<Resultado> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return { ok: false, error: s.error };
  const admin = crearClienteAdmin();
  const { error } = await admin.from("usuarios").update({ puede_aprobar: puede }).eq("user_id", userId);
  if (error) return { ok: false, error: "No se pudo actualizar." };
  return { ok: true };
}

/** Cédulas de los colaboradores asignados a un aprobador (para el modal). */
export async function listarColaboradoresAsignados(userId: string): Promise<EmpleadoRef[]> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return [];
  const admin = crearClienteAdmin();
  const { data } = await admin.from("aprobador_colaborador").select("documento").eq("aprobador_user_id", userId);
  const docs = (data ?? []).map((r) => r.documento);
  if (!docs.length) return [];
  const refs = await Promise.all(docs.map(async (doc) => {
    const { data: emp } = await admin.rpc("empleado_por_documento", { p_doc: doc });
    const fila = Array.isArray(emp) ? emp[0] : null;
    return fila
      ? { documento: fila.documento, nombre: fila.nombre, centroCosto: fila.centro_costo, cargo: fila.cargo }
      : { documento: doc, nombre: "(empleado no encontrado)", centroCosto: "", cargo: "" };
  }));
  return refs.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** Reemplaza el conjunto de colaboradores de un aprobador con el set recibido. */
export async function guardarColaboradores(userId: string, documentos: string[]): Promise<Resultado> {
  const s = await sesionLeadRRHH();
  if (!s.ok) return { ok: false, error: s.error };
  const docs = [...new Set(documentos.map(soloDigitos).filter(Boolean))];
  const admin = crearClienteAdmin();
  const { error: errDel } = await admin.from("aprobador_colaborador").delete().eq("aprobador_user_id", userId);
  if (errDel) return { ok: false, error: "No se pudo actualizar la lista." };
  if (docs.length) {
    const { error } = await admin.from("aprobador_colaborador")
      .insert(docs.map((doc) => ({ aprobador_user_id: userId, documento: doc })));
    if (error) return { ok: false, error: "No se pudo guardar la lista." };
  }
  // `puede_aprobar` se deriva de la lista: con colaboradores aprueba, sin ellos no.
  await admin.from("usuarios").update({ puede_aprobar: docs.length > 0 }).eq("user_id", userId);
  return { ok: true };
}
