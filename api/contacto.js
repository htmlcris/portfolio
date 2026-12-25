// POST /api/contacto: envía por correo las solicitudes del formulario, con Resend.
import { Resend } from "resend";

const REMITENTE = "Portafolio <onboarding@resend.dev>";
const LIMITES = { nombre: 100, correo: 254, solicitud: 3000 };
const CORREO = /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const responder = (status, cuerpo) => Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  // Solo acepta envíos hechos desde esta misma web.
  const origen = request.headers.get("origin");
  if (origen && URL.parse(origen)?.host !== request.headers.get("host")) {
    return responder(403, { error: "origen_no_permitido" });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return responder(415, { error: "formato_no_admitido" });
  }

  let datos;
  try {
    const texto = await request.text();
    if (texto.length > 20_000) return responder(413, { error: "demasiado_largo" });
    datos = JSON.parse(texto);
  } catch {
    return responder(400, { error: "datos_invalidos" });
  }
  if (!datos || typeof datos !== "object") return responder(400, { error: "datos_invalidos" });

  // Campo trampa: las personas no lo ven, los bots lo llenan. Se les responde como si hubiera salido bien.
  if (datos.sitio) return responder(200, { ok: true });

  const limpio = {};
  for (const [campo, limite] of Object.entries(LIMITES)) {
    const valor = typeof datos[campo] === "string" ? datos[campo].trim() : "";
    if (!valor || valor.length > limite) return responder(400, { error: "datos_invalidos", campo });
    limpio[campo] = valor;
  }
  if (!CORREO.test(limpio.correo)) return responder(400, { error: "datos_invalidos", campo: "correo" });
  const nombre = limpio.nombre.replace(/[\r\n\t]+/g, " ");

  const { RESEND_API_KEY, CONTACTO_DESTINO, CONTACTO_REMITENTE } = process.env;
  if (!RESEND_API_KEY || !CONTACTO_DESTINO) {
    console.error("Contacto: falta RESEND_API_KEY o CONTACTO_DESTINO.");
    return responder(500, { error: "sin_configurar" });
  }

  try {
    const { data, error } = await new Resend(RESEND_API_KEY).emails.send(
      {
        from: CONTACTO_REMITENTE || REMITENTE,
        to: [CONTACTO_DESTINO],
        replyTo: limpio.correo,
        subject: `Nueva solicitud de ${nombre}`,
        text: `Nombre: ${nombre}\nCorreo: ${limpio.correo}\n\n${limpio.solicitud}\n\nEnviado desde el formulario de tu portafolio. Al responder, le escribes a ${limpio.correo}.`,
      },
      // Si la persona reintenta el mismo mensaje, Resend no lo manda dos veces.
      UUID.test(datos.id) ? { idempotencyKey: `contacto/${datos.id}` } : undefined,
    );
    if (error) {
      console.error("Contacto: Resend rechazó el envío:", error.name, error.message);
      return responder(502, { error: "envio_fallido" });
    }
    console.log("Contacto: enviado", data.id);
    return responder(200, { ok: true });
  } catch (error) {
    console.error("Contacto: no se pudo llamar a Resend:", error.name);
    return responder(502, { error: "envio_fallido" });
  }
}
