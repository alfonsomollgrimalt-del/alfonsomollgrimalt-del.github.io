import { test } from "node:test";
import assert from "node:assert/strict";
import { validarUrlMaps, extraerCoordenadas, resolverDestino, kmPorCarretera } from "../api/km.js";

test("solo acepta enlaces https de Google Maps", () => {
  assert.ok(validarUrlMaps("https://maps.app.goo.gl/AbC123xYz"));
  assert.ok(validarUrlMaps("https://goo.gl/maps/AbC123xYz"));
  assert.equal(validarUrlMaps("http://maps.app.goo.gl/AbC123"), null);
  assert.equal(validarUrlMaps("https://example.com/maps/AbC123"), null);
  assert.equal(validarUrlMaps("https://goo.gl/otra-cosa"), null);
  assert.equal(validarUrlMaps("no es un enlace"), null);
});

test("extrae coordenadas de la URL final de Maps", () => {
  assert.deepEqual(
    extraerCoordenadas("https://www.google.com/maps/place/Manacor/@39.5696,3.2090,17z/data=!3d39.5696!4d3.2090"),
    { lat: 39.5696, lon: 3.209 }
  );
  assert.deepEqual(
    extraerCoordenadas("https://www.google.com/maps?q=39.5696,3.2090"),
    { lat: 39.5696, lon: 3.209 }
  );
  assert.equal(extraerCoordenadas("https://www.google.com/maps/place/Manacor"), null);
});

test("sigue la redirección del enlace corto y saca el destino", async () => {
  const fetchSimulado = async (url) => {
    if (url.startsWith("https://maps.app.goo.gl/")) {
      return new Response(null, {
        status: 302,
        headers: { location: "https://www.google.com/maps/place/Manacor/@39.5696,3.2090,17z/data=!3d39.5696!4d3.2090" },
      });
    }
    throw new Error("no debería llegar aquí");
  };
  const destino = await resolverDestino(new URL("https://maps.app.goo.gl/PruebaGenerica123"), fetchSimulado);
  assert.deepEqual(destino, { lat: 39.5696, lon: 3.209 });
});

test("no sigue redirecciones fuera de Google Maps", async () => {
  const fetchSimulado = async () =>
    new Response(null, { status: 302, headers: { location: "https://example.com/robo" } });
  await assert.rejects(
    resolverDestino(new URL("https://maps.app.goo.gl/PruebaGenerica123"), fetchSimulado),
    /redireccion_no_permitida/
  );
});

test("calcula ida e ida y vuelta con OSRM (simulado)", async () => {
  const fetchSimulado = async () =>
    new Response(JSON.stringify({ routes: [{ distance: 38496 }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  assert.deepEqual(await kmPorCarretera({ lat: 39.5696, lon: 3.209 }, fetchSimulado), {
    kmIda: 38.5,
    kmIdaVuelta: 77,
  });
});
