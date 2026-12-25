// Servidor para probar el portafolio en tu computadora: npm run dev
// En Vercel no se usa; allí se publican los archivos y api/contacto.js directamente.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { POST } from "./api/contacto.js";

const PUERTO = Number(process.env.PORT) || 4173;
const RAIZ = import.meta.dirname;
const TIPOS = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2",
};
// Solo se sirve la web. Así .env.local nunca queda accesible.
const PUBLICOS = ["index.html", "styles.css", "script.js"];
const CARPETAS = ["assets", "version-anterior"];

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === "/api/contacto") {
      if (req.method !== "POST") return res.writeHead(405, { Allow: "POST" }).end();
      const partes = [];
      for await (const parte of req) partes.push(parte);
      const r = await POST(new Request(url, { method: "POST", headers: req.headers, body: Buffer.concat(partes) }));
      return res.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
    }
    let ruta = decodeURIComponent(url.pathname).slice(1);
    if (!ruta || ruta.endsWith("/")) ruta += "index.html";
    const archivo = resolve(RAIZ, ruta);
    const permitido = PUBLICOS.some(p => archivo === resolve(RAIZ, p)) || CARPETAS.some(c => archivo.startsWith(resolve(RAIZ, c) + sep));
    const tipo = TIPOS[extname(archivo)];
    if (!permitido || !tipo) return res.writeHead(404).end("No encontrado");
    res.writeHead(200, { "Content-Type": tipo, "Cache-Control": "no-cache" }).end(await readFile(archivo));
  } catch (error) {
    if (!res.headersSent) res.writeHead(error.code === "ENOENT" ? 404 : 500);
    res.end();
  }
}).listen(PUERTO, "localhost", () => console.log(`Portafolio en http://localhost:${PUERTO}`));
