// Rutina de km para la app de partes de Talleres Servera.
// Recibe un enlace corto de Google Maps, sigue la redirección en servidor,
// extrae las coordenadas del destino y calcula los km por carretera (OSRM)
// desde Talleres Servera. No guarda ubicaciones ni nombres: solo calcula.
//
// POST /api/km   { "url": "https://maps.app.goo.gl/..." }
// Respuesta:     { "ok": true, "kmIda": 38.5, "kmIdaVuelta": 77 }

const ORIGEN = { lat: 39.4942918, lon: 2.8866466 }; // Tallers Servera, Ronda de Ponent 9, 07620 Llucmajor (OpenStreetMap)
const ORIGEN_PERMITIDO = "https://alfonsomollgrimalt-del.github.io";
const MAX_REDIRECCIONES = 5;
const MAX_BYTES_HTML = 200 * 1024;
const TIMEOUT_MS = 8000;

// Solo dominios de Google Maps. Nunca se sigue un enlace a otro dominio.
const HOSTS_ENTRADA = new Set(["maps.app.goo.gl", "goo.gl", "www.google.com", "maps.google.com", "google.com"]);
function hostPermitido(host) {
  if (HOSTS_ENTRADA.has(host)) return true;
  // Redirecciones de Google pueden ir a dominios locales de Google Maps.
  return /^www\.google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) || /^maps\.google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);
}

export function validarUrlMaps(texto) {
  let u;
  try { u = new URL(String(texto || "").trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  if (!hostPermitido(u.hostname)) return null;
  if (u.hostname === "goo.gl" && !u.pathname.startsWith("/maps/")) return null;
  return u;
}

function coordenadasValidas(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && !(lat === 0 && lon === 0);
}

// Extrae coordenadas de una URL final de Google Maps o de un trozo de HTML.
export function extraerCoordenadas(texto) {
  const t = String(texto || "");
  let dec = t;
  try { dec = decodeURIComponent(t); } catch { /* se usa tal cual */ }
  let m = dec.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (m && coordenadasValidas(+m[1], +m[2])) return { lat: +m[1], lon: +m[2] };
  m = dec.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/);
  if (m && coordenadasValidas(+m[1], +m[2])) return { lat: +m[1], lon: +m[2] };
  m = dec.match(/[?&](?:q|query|ll|center|destination|daddr)=(-?\d{1,3}\.\d+)[,\s]+(-?\d{1,3}\.\d+)/i);
  if (m && coordenadasValidas(+m[1], +m[2])) return { lat: +m[1], lon: +m[2] };
  m = dec.match(/\/(?:place|search)\/(-?\d{1,3}\.\d+)[,\s]+(-?\d{1,3}\.\d+)/i);
  if (m && coordenadasValidas(+m[1], +m[2])) return { lat: +m[1], lon: +m[2] };
  // Coordenadas dentro del HTML de la página final (patrones de Google).
  m = dec.match(/\[(-?\d{1,3}\.\d{4,}),(-?\d{1,3}\.\d{4,})\]/);
  if (m && coordenadasValidas(+m[1], +m[2])) return { lat: +m[1], lon: +m[2] };
  return null;
}

async function fetchConTimeout(url, opciones = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...opciones, signal: ctrl.signal, redirect: "manual" });
  } finally {
    clearTimeout(timer);
  }
}

// Sigue redirecciones solo dentro de dominios de Google Maps.
export async function resolverDestino(urlInicial, fetchFn = fetchConTimeout) {
  let actual = urlInicial;
  for (let i = 0; i <= MAX_REDIRECCIONES; i++) {
    const directas = extraerCoordenadas(actual.href);
    if (directas && i > 0) return directas;
    const res = await fetchFn(actual.href, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; FONSISNET-parte-km/1.0)" },
    });
    const destino = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && destino) {
      const siguiente = new URL(destino, actual);
      if (siguiente.protocol !== "https:" || !hostPermitido(siguiente.hostname)) {
        throw new Error("redireccion_no_permitida");
      }
      const coords = extraerCoordenadas(siguiente.href);
      if (coords) return coords;
      actual = siguiente;
      continue;
    }
    if (res.ok) {
      const coordsUrl = extraerCoordenadas(actual.href);
      if (coordsUrl) return coordsUrl;
      // Último recurso: buscar coordenadas en un trozo limitado del HTML.
      const lector = res.body?.getReader();
      if (!lector) throw new Error("sin_coordenadas");
      let leido = 0;
      let texto = "";
      const decodificador = new TextDecoder();
      while (leido < MAX_BYTES_HTML) {
        const { done, value } = await lector.read();
        if (done) break;
        leido += value.byteLength;
        texto += decodificador.decode(value, { stream: true });
        const coords = extraerCoordenadas(texto);
        if (coords) { try { await lector.cancel(); } catch {} return coords; }
      }
      try { await lector.cancel(); } catch {}
      throw new Error("sin_coordenadas");
    }
    throw new Error("maps_no_responde");
  }
  throw new Error("demasiadas_redirecciones");
}

export async function kmPorCarretera(destino, fetchFn = fetch) {
  const url = `https://router.project-osrm.org/route/v1/driving/${ORIGEN.lon},${ORIGEN.lat};${destino.lon},${destino.lat}?overview=false`;
  const res = await fetchFn(url);
  if (!res.ok) throw new Error("ruta_no_disponible");
  const data = await res.json();
  if (!data?.routes?.length) throw new Error("sin_ruta");
  const ida = Math.round((data.routes[0].distance / 1000) * 10) / 10;
  return { kmIda: ida, kmIdaVuelta: Math.round(ida * 2 * 10) / 10 };
}


// Versión Netlify de la misma rutina (alternativa si Vercel sigue bloqueado).
// POST /api/km  { "url": "https://maps.app.goo.gl/..." }
export const config = { path: "/api/km" };

function respuesta(status, datos, origen) {
  const cabeceras = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
  };
  if (origen === ORIGEN_PERMITIDO) {
    cabeceras["Access-Control-Allow-Origin"] = ORIGEN_PERMITIDO;
    cabeceras["Vary"] = "Origin";
  }
  return new Response(status === 204 ? null : JSON.stringify(datos), { status, headers: cabeceras });
}

export default async function handler(req) {
  const origen = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") return respuesta(204, null, origen);
  if (req.method !== "POST") return respuesta(405, { ok: false, error: "metodo_no_permitido" }, origen);
  if (origen && origen !== ORIGEN_PERMITIDO) return respuesta(403, { ok: false, error: "origen_no_permitido" }, origen);
  const texto = await req.text();
  if (texto.length > 4096) return respuesta(413, { ok: false, error: "demasiado_grande" }, origen);
  let cuerpo = null;
  try { cuerpo = JSON.parse(texto); } catch { cuerpo = null; }
  const url = validarUrlMaps(cuerpo?.url);
  if (!url) return respuesta(400, { ok: false, error: "enlace_no_valido" }, origen);
  try {
    const destino = await resolverDestino(url);
    const km = await kmPorCarretera(destino);
    return respuesta(200, { ok: true, ...km }, origen);
  } catch {
    return respuesta(502, { ok: false, error: "no_se_pudo_calcular" }, origen);
  }
}
