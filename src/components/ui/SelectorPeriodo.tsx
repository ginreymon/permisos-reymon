"use client";

import { useEffect, useRef, useState } from "react";

export interface RangoFechas { desde: string; hasta: string } // ISO 'YYYY-MM-DD'; "" = sin tope

const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const fmtCorto = (s: string) => { const d = fromIso(s); return `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`; };

type Preset = "semana" | "mes" | "anio" | "custom";

// Presets relativos a hoy (inclusive): última semana / mes / año.
function rangoPreset(p: Exclude<Preset, "custom">): RangoFechas {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const desde = new Date(hoy);
  if (p === "semana") desde.setDate(hoy.getDate() - 6);
  else if (p === "mes") desde.setMonth(hoy.getMonth() - 1);
  else desde.setFullYear(hoy.getFullYear() - 1);
  return { desde: iso(desde), hasta: iso(hoy) };
}

export default function SelectorPeriodo({ valor, onChange }: {
  valor: RangoFechas;
  onChange: (r: RangoFechas) => void;
}) {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<Preset>("custom");
  const [sel, setSel] = useState<RangoFechas>(valor);
  const [vista, setVista] = useState(() => fromIso(valor.hasta || iso(new Date())));
  const box = useRef<HTMLDivElement>(null);

  // Cerrar al clicar afuera.
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  function elegirPreset(p: Preset) {
    setPreset(p);
    if (p !== "custom") { const r = rangoPreset(p); setSel(r); setVista(fromIso(r.hasta)); }
  }

  function clicDia(d: Date) {
    setPreset("custom");
    const s = iso(d);
    if (!sel.desde || sel.hasta) { setSel({ desde: s, hasta: "" }); return; }
    if (s < sel.desde) setSel({ desde: s, hasta: sel.desde });
    else setSel({ desde: sel.desde, hasta: s });
  }

  function aplicar() {
    onChange(sel.hasta ? sel : { desde: sel.desde, hasta: sel.desde });
    setOpen(false);
  }

  const etiqueta = valor.desde ? `${fmtCorto(valor.desde)} – ${fmtCorto(valor.hasta)}` : "Todo";

  // Grilla de 6 semanas (lunes primero) para el mes en vista.
  const y = vista.getFullYear(), m = vista.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const dias = Array.from({ length: 42 }, (_, i) => new Date(y, m, 1 - offset + i));

  const enRango = (d: Date) => !!sel.desde && !!sel.hasta && iso(d) >= sel.desde && iso(d) <= sel.hasta;
  const esBorde = (d: Date) => iso(d) === sel.desde || iso(d) === sel.hasta;

  return (
    <div className="rp" ref={box}>
      <label className="label" htmlFor="rp-btn">Periodo</label>
      <button id="rp-btn" type="button" className="rp-trigger"
        onClick={() => { setSel(valor); setOpen((o) => !o); }}>
        📅 {etiqueta}
      </button>

      {open && (
        <div className="rp-pop">
          <div className="rp-presets">
            {([["semana", "Última semana"], ["mes", "Último mes"], ["anio", "Último año"], ["custom", "Personalizado"]] as [Preset, string][])
              .map(([k, txt]) => (
                <button key={k} type="button" className={`rp-preset ${preset === k ? "on" : ""}`}
                  onClick={() => elegirPreset(k)}>{txt}</button>
              ))}
            <button type="button" className="rp-apply" onClick={aplicar}>Aplicar</button>
          </div>

          <div className="rp-cal">
            <div className="rp-cal-h">
              <button type="button" onClick={() => setVista(new Date(y, m - 1, 1))} aria-label="Mes anterior">‹</button>
              <span>{MESES[m][0].toUpperCase() + MESES[m].slice(1)} {y}</span>
              <button type="button" onClick={() => setVista(new Date(y, m + 1, 1))} aria-label="Mes siguiente">›</button>
            </div>
            <div className="rp-dow">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
            <div className="rp-grid">
              {dias.map((d, i) => (
                <button key={i} type="button"
                  className={`rp-day${d.getMonth() !== m ? " fuera" : ""}${enRango(d) ? " rango" : ""}${esBorde(d) ? " borde" : ""}`}
                  onClick={() => clicDia(d)}>{d.getDate()}</button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
