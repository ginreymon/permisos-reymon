"use server";

import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { aTitulo, soloDigitos, esCargoDirectivo } from "@/lib/colaborador/identidad";
import { sumarMinutosHora } from "@/lib/colaborador/hora";
import { fmtDuracion } from "@/lib/colaborador/formato";
import { clasificar, soporteVencido, vencimientoSoporte, cupoDelMes, instanteBogota, type SolicitudCupo } from "@/lib/reglas";
import {
  NOMBRE_AREA, type DescuentoTipo, type EstadoRRHH, type RrhhVista, type SoporteTipo,
} from "@/lib/rrhh/vista";
import type { ResultadoEmpleado, ResultadoCrearCoord } from "@/app/actions/coordinador";
import type { CodigoTipo, EstadoSolicitud, Database } from "@/lib/supabase/database.types";

type SolicitudInsert = Database["permisos"]["Tables"]["solicitudes"]["Insert"];

const MS_24H = 24 * 3600 * 1000; // ventana de 24 h (urgente)

const TIPO_NOMBRE: Record<CodigoTipo, string> = {
  PP: "Personal", PM: "Médico", PA: "ARL", PE: "Escolar",
};

const COLS =
  "id,documento,nombre,centro_costo,tipo,fecha,hora_salida,minutos,min_cubierto,min_personal," +
  "estado,soporte_path,salida_real,regreso_real,sin_regreso,alerta_rrhh";

interface Fila {
  id: number; documento: string; nombre: string; centro_costo: string; tipo: CodigoTipo;
  fecha: string; hora_salida: string; minutos: number; min_cubierto: number; min_personal: number;
  estado: EstadoSolicitud; soporte_path: string | null;
  salida_real: string | null; regreso_real: string | null; sin_regreso: boolean; alerta_rrhh: boolean;
}

function hhmmBogota(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString("es-CO", {
    hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Bogota",
  });
}

interface Descuento { tipo: DescuentoTipo; min: number | null; total: number | null; razon: string }

/** Traduce la clasificación de reglas a la columna Descuento (una idea por fila). */
function aDescuento(codigo: string, minutos: number, minPersonal: number): Descuento {
  switch (codigo) {
    case "descontable": return { tipo: "descontable", min: minutos, total: null, razon: "permiso personal" };
    case "sin_soporte": return { tipo: "descontable", min: minutos, total: null, razon: "sin soporte" };
    case "cupo_agotado": return { tipo: "descontable", min: minutos, total: null, razon: "cupo agotado" };
    case "no_descontable": return { tipo: "no_descontable", min: 0, total: null, razon: "" };
    case "soporte_pendiente": return { tipo: "por_definir", min: null, total: null, razon: "según soporte" };
    case "repartido": return { tipo: "parcial", min: minPersonal, total: minutos, razon: "cupo del mes agotado" };
    default: return { tipo: "no_aplica", min: null, total: null, razon: "" };
  }
}

/** Estado de la vista RRHH. null = no autenticado / no es RRHH. */
export async function estadoRRHH(): Promise<EstadoRRHH | null> {
  const supa = await crearClienteServidor();
  const { data: { user } } = await supa.auth.getUser();
  if (!user) return null;
  const { data: rol } = await supa.rpc("mi_rol");
  if (rol !== "rrhh") return null;

  const [{ data: tiposRaw }, { data: filasRaw }, { data: syncRaw }, { data: puedeAprobar }] = await Promise.all([
    supa.from("tipos_permiso").select("codigo,exige_soporte"),
    supa.from("solicitudes").select(COLS).order("id", { ascending: false }),
    supa.rpc("resumen_sync"),
    supa.rpc("puedo_aprobar"),
  ]);
  const exige = new Map((tiposRaw ?? []).map((t) => [t.codigo, t.exige_soporte]));
  const filas = (filasRaw ?? []) as unknown as Fila[];
  const sync = (syncRaw ?? [])[0] as { ultima_sync: string | null; empleados_activos: number } | undefined;

  const ahora = new Date();
  const permisos: RrhhVista[] = filas.map((f) => {
    const salida = f.hora_salida.slice(0, 5);
    const regresoAut = sumarMinutosHora(salida, f.minutos);
    const exigeSoporte = exige.get(f.tipo) ?? false;
    const tieneSoporte = !!f.soporte_path;
    const regresoReal = f.regreso_real ? new Date(f.regreso_real) : null;
    const plazoVencido = exigeSoporte && !tieneSoporte &&
      soporteVencido(ahora, regresoReal, f.fecha, f.hora_salida, f.minutos);
    const activo = f.estado === "aprobado" || f.estado === "en_curso" || f.estado === "cerrado";

    // ── Soporte ──
    let soporteTipo: SoporteTipo;
    let venceEnMin: number | null = null;
    if (!activo) soporteTipo = "no_aplica";
    else if (!exigeSoporte) soporteTipo = "no_requiere";
    else if (tieneSoporte) soporteTipo = "adjunto";
    else if (plazoVencido) soporteTipo = "no_entregado";
    else {
      soporteTipo = "pendiente";
      const vence = vencimientoSoporte(regresoReal, f.fecha, f.hora_salida, f.minutos);
      venceEnMin = Math.round((vence.getTime() - ahora.getTime()) / 60000);
    }

    // ── Descuento (reusa la clasificación probada) ──
    const clase = clasificar({
      estado: f.estado, tipoEsPersonal: f.tipo === "PP", exigeSoporte, tieneSoporte,
      plazoVencido, minutos: f.minutos, minCubierto: f.min_cubierto, minPersonal: f.min_personal,
    });
    const d = aDescuento(clase.codigo, f.minutos, f.min_personal);

    // ── Horas (compactas, una línea) ──
    const salidaR = hhmmBogota(f.salida_real);
    const regresoR = hhmmBogota(f.regreso_real);
    let real = "—";
    let realMin = 0;
    if (salidaR && f.sin_regreso) {
      real = `${salidaR} · sin regreso`;
      realMin = f.minutos;
    } else if (salidaR && regresoR) {
      real = `${salidaR}–${regresoR}`;
      realMin = Math.round((new Date(f.regreso_real!).getTime() - new Date(f.salida_real!).getTime()) / 60000);
    } else if (salidaR) {
      real = `${salidaR}–—`;
    }

    return {
      id: f.id, documento: f.documento, nombre: f.nombre,
      area: NOMBRE_AREA[f.centro_costo] ?? aTitulo(f.centro_costo),
      tipo: f.tipo, tipoNombre: TIPO_NOMBRE[f.tipo],
      fecha: f.fecha, fechaCorta: `${f.fecha.slice(8)}/${f.fecha.slice(5, 7)}`,
      autorizado: `${salida}–${regresoAut}`,
      real, realMin, minutos: f.minutos, duracion: fmtDuracion(f.minutos),
      estado: f.estado,
      soporteTipo, venceEnMin,
      descuentoTipo: d.tipo, descuentoMin: d.min, descuentoTotal: d.total, descuentoRazon: d.razon,
      sinRegreso: f.sin_regreso, alertaRRHH: f.alerta_rrhh,
    } satisfies RrhhVista;
  });

  const areas = [...new Set(permisos.map((p) => p.area))].sort();
  return {
    permisos, areas,
    ultimaSync: sync?.ultima_sync ?? null,
    empleadosActivos: sync?.empleados_activos ?? 0,
    puedeAprobar: puedeAprobar === true,
  };
}

// ── Logout ────────────────────────────────────────────────────────────────────
export async function cerrarSesion(): Promise<void> {
  const supa = await crearClienteServidor();
  await supa.auth.signOut();
}

// ── Ver soporte (URL firmada corta) ──────────────────────────────────────────
export async function verSoporte(id: number): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const supa = await crearClienteServidor();
  const { data: { user } } = await supa.auth.getUser();
  if (!user) return { ok: false, error: "Tu sesión expiró." };
  const { data: sol } = await supa.from("solicitudes").select("soporte_path").eq("id", id).single();
  if (!sol?.soporte_path) return { ok: false, error: "No hay documento soporte." };

  const admin = crearClienteAdmin();
  const { data, error } = await admin.storage.from("permisos-soportes").createSignedUrl(sol.soporte_path, 300);
  if (error || !data) return { ok: false, error: "No se pudo abrir el soporte." };
  return { ok: true, url: data.signedUrl };
}

// ── Crear permiso por cédula (RRHH) ────────────────────────────────────────────
// RRHH genera permisos como un coordinador, pero con alcance global (no está atado
// a un centro de costo): puede hacerlo para cualquier empleado activo. Reutiliza la
// vista CrearPorCedula con esDirector=false → urgentes de colaborador nacen aprobados;
// los de cargos directivos quedan pendientes para la Dirección General.

/** Valida sesión de RRHH. */
async function sesionRRHH() {
  const supa = await crearClienteServidor();
  const { data: { user } } = await supa.auth.getUser();
  if (!user) return { ok: false as const, error: "Tu sesión expiró." };
  const { data: rol } = await supa.rpc("mi_rol");
  if (rol !== "rrhh") return { ok: false as const, error: "Solo Talento Humano puede hacer esto." };
  return { ok: true as const, user, supa };
}

/** Busca un empleado activo por cédula para prellenar el formulario. Alcance global. */
export async function buscarEmpleadoRRHH(cedulaRaw: string): Promise<ResultadoEmpleado> {
  const s = await sesionRRHH();
  if (!s.ok) return { ok: false, error: s.error };
  const cedula = soloDigitos(cedulaRaw);
  if (!cedula) return { ok: false, error: "Escribe la cédula del colaborador." };

  const admin = crearClienteAdmin();
  const { data: emp } = await admin.rpc("empleado_por_documento", { p_doc: cedula });
  const fila = Array.isArray(emp) ? emp[0] : null;
  if (!fila) return { ok: false, error: "No encontramos un empleado activo con esa cédula." };

  const { data: previasRaw } = await admin
    .from("solicitudes").select("tipo,fecha,estado,min_cubierto").eq("documento", cedula);

  return {
    ok: true,
    empleado: {
      documento: fila.documento, nombre: fila.nombre, area: fila.centro_costo,
      cargo: fila.cargo ?? "", esDirectivo: esCargoDirectivo(fila.cargo),
    },
    previas: (previasRaw ?? []) as SolicitudCupo[],
  };
}

const esquemaCrearRRHH = z.object({
  cedula: z.string(),
  tipo: z.enum(["PP", "PM", "PA", "PE"]),
  horas: z.coerce.number().int().min(0).max(8),
  minutos: z.coerce.number().int().min(0).max(59),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "fecha inválida"),
  hora: z.string().regex(/^\d{2}:\d{2}$/, "hora inválida"),
  observaciones: z.string().max(500).optional(),
});

export async function crearComoRRHH(formData: FormData): Promise<ResultadoCrearCoord> {
  const s = await sesionRRHH();
  if (!s.ok) return { ok: false, error: s.error };

  const parsed = esquemaCrearRRHH.safeParse({
    cedula: formData.get("cedula"),
    tipo: formData.get("tipo"),
    horas: formData.get("horas"),
    minutos: formData.get("minutos"),
    fecha: formData.get("fecha"),
    hora: formData.get("hora"),
    observaciones: formData.get("observaciones") || undefined,
  });
  if (!parsed.success) return { ok: false, error: "Revisa los datos del permiso." };
  const d = parsed.data;
  const cedula = soloDigitos(d.cedula);
  const minutos = d.horas * 60 + d.minutos;
  if (minutos <= 0) return { ok: false, error: "La duración no puede ser cero." };

  const faltaMs = instanteBogota(d.fecha, d.hora).getTime() - Date.now();
  if (faltaMs <= 0) return { ok: false, error: "La hora de salida ya pasó." };
  const urgente = faltaMs <= MS_24H; // dentro de las próximas 24 h

  const admin = crearClienteAdmin();
  const { data: emp } = await admin.rpc("empleado_por_documento", { p_doc: cedula });
  const fila = Array.isArray(emp) ? emp[0] : null;
  if (!fila) return { ok: false, error: "No encontramos un empleado activo con esa cédula." };

  const directivo = esCargoDirectivo(fila.cargo);

  // Mismas reglas que un coordinador normal (RRHH no es la Dirección General):
  //  - Colaborador: solo urgente (<24 h); nace aprobado por RRHH.
  //  - Cargo directivo: solo futuro (>24 h) -> pendiente para la Dirección General.
  //    El urgente de un directivo lo genera la propia Dirección General.
  let estado: EstadoSolicitud;
  let decidioId: string | null = null;
  if (directivo) {
    if (urgente) return { ok: false, error: "Un permiso urgente de un cargo directivo lo genera la Dirección General." };
    estado = "pendiente";
  } else {
    if (!urgente) return { ok: false, error: "Con más de 24 horas de anticipación, el permiso lo solicita el propio colaborador." };
    estado = "aprobado"; decidioId = s.user.id;
  }

  const { data: tp } = await admin.from("tipos_permiso").select("tope_min_mes").eq("codigo", d.tipo).single();
  const { data: previasRaw } = await admin
    .from("solicitudes").select("tipo,fecha,estado,min_cubierto").eq("documento", cedula);
  const reparto = cupoDelMes(
    minutos, tp?.tope_min_mes ?? null, (previasRaw ?? []) as SolicitudCupo[],
    d.tipo, d.fecha, estado === "aprobado" ? "definitivo" : "preview",
  );

  const row: SolicitudInsert = {
    documento: cedula, nombre: fila.nombre, centro_costo: fila.centro_costo,
    tipo: d.tipo, fecha: d.fecha, hora_salida: d.hora, minutos,
    observaciones: d.observaciones ?? null,
    min_cubierto: reparto.cubierto, min_personal: reparto.personal,
    creado_por: s.user.id, para_director: directivo,
    estado, decidido_por: decidioId,
    decidido_en: decidioId ? new Date().toISOString() : null,
  };

  const { data: creada, error } = await admin.from("solicitudes").insert(row).select("id").single();
  if (error || !creada) return { ok: false, error: "No se pudo crear el permiso. Intenta de nuevo." };

  const file = formData.get("soporte");
  if (file instanceof File && file.size > 0) {
    const path = `${cedula}/${creada.id}/${crypto.randomUUID()}.jpg`;
    const up = await admin.storage.from("permisos-soportes").upload(path, file, {
      contentType: file.type || "image/jpeg", upsert: false,
    });
    if (!up.error) {
      await admin.from("solicitudes").update({ soporte_path: path, soporte_subido_en: new Date().toISOString() }).eq("id", creada.id);
    }
  }
  return { ok: true, id: creada.id, pendiente: estado === "pendiente" };
}
