// Los ojos del retrato siguen al puntero. Sin puntero, conservan la mirada del logo.
(() => {
  const cara = document.querySelector(".cara");
  if (!cara || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // centro: punto medio de cada ojo; x, y: posición original de la pupila.
  const ojos = [...cara.querySelectorAll(".pupila")].map((pupila, i) => {
    const x = +pupila.getAttribute("cx"), y = +pupila.getAttribute("cy");
    const centro = [{ x: 452, y: 934 }, { x: 842, y: 913 }][i];
    return { pupila, x, y, centro, dx: 0, dy: 0, metaX: 0, metaY: 0 };
  });
  const alcance = { x: 58, y: 40 };
  let cuadro = 0;

  function mover() {
    let quieto = true;
    for (const o of ojos) {
      o.dx += (o.metaX - o.dx) * 0.18;
      o.dy += (o.metaY - o.dy) * 0.18;
      if (Math.abs(o.metaX - o.dx) + Math.abs(o.metaY - o.dy) > 0.2) quieto = false;
      o.pupila.setAttribute("transform", `translate(${o.dx.toFixed(1)} ${o.dy.toFixed(1)})`);
    }
    cuadro = quieto ? 0 : requestAnimationFrame(mover);
  }
  const animar = () => { cuadro ||= requestAnimationFrame(mover); };

  addEventListener("pointermove", evento => {
    const matriz = cara.getScreenCTM();
    if (!matriz || cara.getBoundingClientRect().bottom < 0) return;
    const p = new DOMPoint(evento.clientX, evento.clientY).matrixTransform(matriz.inverse());
    for (const o of ojos) {
      const vx = p.x - o.centro.x, vy = p.y - o.centro.y;
      const largo = Math.hypot(vx, vy) || 1;
      const fuerza = Math.min(1, largo / 320);
      o.metaX = o.centro.x + (vx / largo) * alcance.x * fuerza - o.x;
      o.metaY = o.centro.y + (vy / largo) * alcance.y * fuerza - o.y;
    }
    animar();
  }, { passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    for (const o of ojos) o.metaX = o.metaY = 0;
    animar();
  });
})();

// Menú: lleva a cada sección y subraya la que se está viendo.
(() => {
  const enlaces = [...document.querySelectorAll('.menu a[href^="#"]')];
  const secciones = enlaces.map(a => document.querySelector(a.hash || a.getAttribute("href")));

  enlaces.forEach((enlace, i) => enlace.addEventListener("click", evento => {
    if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    evento.preventDefault();
    secciones[i].scrollIntoView();
    // Algunas vistas previas no permiten cambiar la dirección; el desplazamiento funciona igual.
    try { history.pushState(null, "", enlace.getAttribute("href")); } catch {}
  }));

  function marcar() {
    const alFinal = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    let actual = 0;
    secciones.forEach((s, i) => { if (s.getBoundingClientRect().top <= innerHeight * 0.35) actual = i; });
    if (alFinal) actual = secciones.length - 1;
    enlaces.forEach((a, i) => {
      if (i === actual && i > 0) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  }
  addEventListener("scroll", marcar, { passive: true });
  addEventListener("resize", marcar);
  marcar();
})();

// Formulario de contacto.
// Envía { nombre, correo, solicitud } en JSON a /api/contacto. Falta crear esa ruta,
// que mandará el correo con Resend. El destinatario y la clave van en el servidor, nunca aquí.
(() => {
  const formulario = document.querySelector(".formulario");
  if (!formulario) return;
  const boton = formulario.querySelector("button");
  const estado = formulario.querySelector(".formulario-estado");
  const campos = [...formulario.querySelectorAll("input, textarea")];
  const textoBoton = boton.textContent;
  const vacio = {
    nombre: "Escribe tu nombre.",
    correo: "Escribe tu correo para poder responderte.",
    solicitud: "Cuéntame qué necesitas.",
  };
  let enviando = false;
  formulario.noValidate = true;

  function validar(campo) {
    let mensaje = "";
    if (!campo.value.trim()) mensaje = vacio[campo.name];
    else if (!campo.validity.valid) mensaje = "Revisa el correo. Debe tener esta forma: nombre@ejemplo.com";
    const aviso = document.getElementById(`${campo.id}-error`);
    aviso.textContent = mensaje;
    aviso.hidden = !mensaje;
    if (mensaje) campo.setAttribute("aria-invalid", "true");
    else campo.removeAttribute("aria-invalid");
    return !mensaje;
  }

  // Un error visible se corrige mientras la persona escribe.
  campos.forEach(campo => campo.addEventListener("input", () => {
    if (campo.hasAttribute("aria-invalid")) validar(campo);
  }));

  formulario.addEventListener("submit", async evento => {
    evento.preventDefault();
    if (enviando) return;
    estado.textContent = "";
    const errores = campos.filter(campo => !validar(campo));
    if (errores.length) return errores[0].focus();

    enviando = true;
    boton.setAttribute("aria-disabled", "true");
    boton.textContent = "Enviando…";
    try {
      const respuesta = await fetch(formulario.action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(campos.map(c => [c.name, c.value.trim()]))),
        signal: AbortSignal.timeout(15000),
      });
      if (!respuesta.ok) throw new Error(`Respuesta ${respuesta.status}`);
      formulario.reset();
      estado.textContent = "Solicitud enviada. Te responderé al correo que escribiste.";
    } catch {
      estado.textContent = "La solicitud no se envió. Tus datos siguen aquí; vuelve a intentarlo en unos minutos.";
    } finally {
      enviando = false;
      boton.removeAttribute("aria-disabled");
      boton.textContent = textoBoton;
    }
  });
})();
