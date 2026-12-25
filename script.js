const calma = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Los retratos siguen al puntero. Al escribir en el formulario, miran el campo activo.
// Sin puntero, conservan la mirada del logo.
(() => {
  if (calma) return;
  const alcance = { x: 58, y: 40 };

  document.querySelectorAll(".cara").forEach(cara => {
    // centro: punto medio de cada ojo; x, y: posición original de la pupila.
    const ojos = [...cara.querySelectorAll(".pupila")].map((pupila, i) => ({
      pupila, x: +pupila.getAttribute("cx"), y: +pupila.getAttribute("cy"),
      centro: [{ x: 452, y: 934 }, { x: 842, y: 913 }][i],
      dx: 0, dy: 0, metaX: 0, metaY: 0,
    }));
    let cuadro = 0, antes = 0;

    function mover(ahora) {
      let quieto = true;
      // Según el tiempo, no los cuadros: igual de suave a 60 que a 144 Hz.
      const avance = 1 - Math.exp(-Math.min(50, ahora - antes) / 85);
      antes = ahora;
      for (const o of ojos) {
        o.dx += (o.metaX - o.dx) * avance;
        o.dy += (o.metaY - o.dy) * avance;
        if (Math.abs(o.metaX - o.dx) + Math.abs(o.metaY - o.dy) > 0.2) quieto = false;
        o.pupila.setAttribute("transform", `translate(${o.dx.toFixed(1)} ${o.dy.toFixed(1)})`);
      }
      cuadro = quieto ? 0 : requestAnimationFrame(mover);
    }
    const animar = () => {
      if (cuadro) return;
      antes = performance.now();
      cuadro = requestAnimationFrame(mover);
    };

    function mirar(x, y) {
      const caja = cara.getBoundingClientRect();
      if (!caja.width || caja.bottom < 0 || caja.top > innerHeight) return;
      const p = new DOMPoint(x, y).matrixTransform(cara.getScreenCTM().inverse());
      for (const o of ojos) {
        const vx = p.x - o.centro.x, vy = p.y - o.centro.y;
        const largo = Math.hypot(vx, vy) || 1;
        const fuerza = Math.min(1, largo / 320);
        o.metaX = o.centro.x + (vx / largo) * alcance.x * fuerza - o.x;
        o.metaY = o.centro.y + (vy / largo) * alcance.y * fuerza - o.y;
      }
      animar();
    }

    let puntero = null;
    addEventListener("pointermove", e => {
      // Varios eventos pueden llegar en un mismo cuadro: basta con medir una vez.
      if (!puntero) requestAnimationFrame(() => { mirar(puntero.clientX, puntero.clientY); puntero = null; });
      puntero = e;
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => {
      for (const o of ojos) o.metaX = o.metaY = 0;
      animar();
    });
    if (cara.classList.contains("cara-contacto")) {
      const mirarCampo = e => {
        const c = e.target.getBoundingClientRect();
        // Avanza con el texto, como si lo fuera leyendo.
        const avance = Math.min(1, (e.target.value || "").length / 40);
        mirar(c.left + c.width * avance, c.top + c.height / 2);
      };
      document.querySelector(".formulario").addEventListener("focusin", mirarCampo);
      document.querySelector(".formulario").addEventListener("input", mirarCampo);
    }
  });
})();

// Barra: se puede detener con su botón, no al pasar el cursor.
(() => {
  const banda = document.querySelector(".banda");
  const boton = banda.querySelector(".banda-pausa");
  boton.hidden = false;
  boton.addEventListener("click", () => {
    const pausada = banda.classList.toggle("pausada");
    boton.setAttribute("aria-label", pausada ? "Reanudar la barra" : "Pausar la barra");
  });
})();

// Texto de «Sobre mí»: se entinta con el desplazamiento.
(() => {
  if (calma) return;
  const parrafo = document.querySelector(".sobre .grande");
  parrafo.innerHTML = parrafo.textContent.trim().split(/\s+/).map(p => `<span>${p}</span>`).join(" ");
  const palabras = [...parrafo.children];
  let pedido = 0;

  function pintar() {
    pedido = 0;
    const caja = parrafo.getBoundingClientRect();
    const avance = (innerHeight * 0.88 - caja.top) / (caja.height + innerHeight * 0.3);
    palabras.forEach((p, i) => {
      const tinta = Math.max(0, Math.min(1, avance * (palabras.length + 5) - i)).toFixed(2);
      if (p.tinta !== tinta) p.style.setProperty("--tinta", p.tinta = tinta);
    });
  }
  const pedir = () => { pedido ||= requestAnimationFrame(pintar); };
  addEventListener("scroll", pedir, { passive: true });
  addEventListener("resize", pedir);
  document.fonts.ready.then(pedir);
  pintar();
})();

// Lenguajes: las fichas caen, se apilan y se pueden arrastrar (Matter.js).
// Sin JavaScript o con movimiento reducido queda la lista normal.
(() => {
  const lista = document.querySelector(".fichas");
  if (calma) return;
  let Engine, Bodies, Body, Composite, Constraint, Sleeping;
  const fichas = [...lista.children];
  const PASO = 1000 / 120;
  let motor, cuerpos = [], cuadro = 0, antes = 0, resto = 0, agarre = null, anchoPrevio = 0;

  // Con letra muy ampliada las fichas no caben en la caja: se queda la lista normal.
  function reservar() {
    lista.classList.remove("vivas");
    lista.classList.add("fisica");
    fichas.forEach(f => { f.style.transform = ""; });
    const cabe = lista.scrollHeight <= lista.clientHeight * 1.2; // Al apilarse ocupan menos que en filas.
    lista.classList.toggle("fisica", cabe);
    return cabe;
  }

  function armar() {
    cancelAnimationFrame(cuadro);
    cuadro = 0;
    agarre = null;
    motor = null;
    anchoPrevio = lista.clientWidth;
    if (!reservar()) return false;
    const base = lista.getBoundingClientRect();
    // Las fichas parten de su lugar en la lista, así no hay salto al activarse.
    const medidas = fichas.map(f => {
      const r = f.getBoundingClientRect();
      return { x: r.left - base.left + r.width / 2, y: r.top - base.top + r.height / 2, w: r.width, h: r.height };
    });
    lista.classList.add("vivas");
    const ancho = lista.clientWidth, alto = lista.clientHeight;
    motor = Engine.create({ enableSleeping: true });
    const pared = (x, y, w, h) => Bodies.rectangle(x, y, w, h, { isStatic: true });
    cuerpos = medidas.map((m, i) => {
      const c = Bodies.rectangle(m.x, m.y, m.w, m.h, { chamfer: { radius: m.h / 2 - 1 }, restitution: 0.35, friction: 0.5, density: 0.001 });
      c.medida = m;
      return c;
    });
    Composite.add(motor.world, [
      pared(ancho / 2, alto + 100, ancho + 800, 200), pared(ancho / 2, -400, ancho + 800, 200),
      pared(-100, alto / 2, 200, alto + 1200), pared(ancho + 100, alto / 2, 200, alto + 1200), ...cuerpos,
    ]);
    dibujar();
    return true;
  }

  function dibujar() {
    cuerpos.forEach((c, i) => {
      const { w, h } = c.medida;
      fichas[i].style.transform = `translate(${(c.position.x - w / 2).toFixed(1)}px, ${(c.position.y - h / 2).toFixed(1)}px) rotate(${c.angle.toFixed(4)}rad)`;
    });
  }

  function paso(ahora) {
    // Paso fijo de 120 Hz: la caída es la misma en cualquier monitor.
    resto += Math.min(50, ahora - antes);
    antes = ahora;
    for (; resto >= PASO; resto -= PASO) {
      // Tienden a enderezarse, para que siempre se puedan leer.
      for (const c of cuerpos) if (!c.isSleeping) Body.setAngularVelocity(c, Body.getAngularVelocity(c) * 0.99 - c.angle * 0.0006);
      Engine.update(motor, PASO);
    }
    dibujar();
    cuadro = !agarre && cuerpos.every(c => c.isSleeping) ? 0 : requestAnimationFrame(paso);
  }
  function andar() {
    cuerpos.forEach(c => Sleeping.set(c, false));
    if (!cuadro) { antes = performance.now(); cuadro = requestAnimationFrame(paso); }
  }

  const punto = e => {
    const r = lista.getBoundingClientRect();
    return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: Math.max(0, Math.min(r.height, e.clientY - r.top)) };
  };
  lista.addEventListener("pointerdown", e => {
    const i = fichas.indexOf(e.target.closest("li"));
    // En pantallas táctiles el dedo desplaza la página; un toque hace saltar la ficha.
    if (i < 0 || !motor || e.pointerType === "touch" || e.button) return;
    e.preventDefault();
    const p = punto(e), c = cuerpos[i];
    agarre = Constraint.create({ pointA: p, bodyB: c, pointB: { x: p.x - c.position.x, y: p.y - c.position.y }, length: 0, stiffness: 0.12, damping: 0.1 });
    Composite.add(motor.world, agarre);
    andar();
  });
  addEventListener("pointermove", e => { if (agarre) agarre.pointA = punto(e); });
  const soltar = () => {
    if (!agarre) return;
    Composite.remove(motor.world, agarre);
    agarre = null;
  };
  addEventListener("pointerup", soltar);
  addEventListener("pointercancel", soltar);
  lista.addEventListener("click", e => {
    const i = fichas.indexOf(e.target.closest("li"));
    if (i < 0 || !motor || e.pointerType !== "touch") return;
    andar();
    Body.setVelocity(cuerpos[i], { x: (Math.random() - 0.5) * 8, y: -13 });
  });

  // El motor pesa 83 KB: se pide solo al acercarse a esta sección.
  const cargar = () => new Promise((bien, mal) => {
    const s = document.createElement("script");
    s.src = "assets/js/matter.min.js";
    s.onload = bien;
    s.onerror = mal;
    document.head.append(s);
  });

  reservar();
  new IntersectionObserver(async (entradas, ojo) => {
    if (!entradas.some(e => e.isIntersecting)) return;
    ojo.disconnect();
    try {
      await Promise.all([cargar(), document.fonts.ready]);
    } catch {
      return lista.classList.remove("fisica"); // Sin motor queda la lista normal.
    }
    ({ Engine, Bodies, Body, Composite, Constraint, Sleeping } = Matter);
    if (!armar()) return;
    new IntersectionObserver((entradas, ojo) => {
      if (!entradas[0].isIntersecting) return;
      ojo.disconnect();
      andar();
      // Saltan en desorden y caen formando una pila.
      cuerpos.forEach((c, i) => {
        Body.setVelocity(c, { x: Math.sin(i * 2.4) * 9 + (lista.clientWidth / 2 - c.position.x) * 0.012, y: -4 - (i % 4) * 2 });
        Body.setAngularVelocity(c, Math.cos(i * 1.7) * 0.09);
      });
    }, { threshold: 0.35 }).observe(lista);
  }, { rootMargin: "800px 0px" }).observe(lista);
  let espera;
  addEventListener("resize", () => {
    clearTimeout(espera);
    espera = setTimeout(() => { if (Engine && lista.clientWidth !== anchoPrevio && armar()) andar(); }, 200);
  });
})();

// Menú: lleva a cada sección y subraya la que se está viendo.
(() => {
  const enlaces = [...document.querySelectorAll('.menu a[href^="#"]')];
  const secciones = enlaces.map(a => document.querySelector(a.hash || a.getAttribute("href")));

  enlaces.forEach((enlace, i) => enlace.addEventListener("click", evento => {
    if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    evento.preventDefault();
    // Con el teclado (detail 0) se llega al instante; con el puntero, deslizando.
    secciones[i].scrollIntoView({ behavior: evento.detail === 0 || calma ? "instant" : "smooth" });
    // Algunas vistas previas no permiten cambiar la dirección; el desplazamiento funciona igual.
    try { history.pushState(null, "", enlace.getAttribute("href")); } catch {}
  }));

  const marcador = document.querySelector(".menu-marcador");
  let previo = -1, pedido = 0;

  function moverMarcador(actual) {
    const enlace = enlaces[actual];
    const visible = actual > 0;
    if (visible) {
      // Si aparece, sale ya en su sitio; si estaba visible, viaja hasta el nuevo enlace.
      marcador.classList.toggle("viaja", previo > 0 && previo !== actual);
      marcador.style.transform = `translate(${enlace.offsetLeft}px, ${enlace.offsetTop + enlace.offsetHeight - 10}px) scaleX(${enlace.offsetWidth})`;
    }
    marcador.classList.toggle("visible", visible);
    previo = actual;
  }

  function marcar() {
    pedido = 0;
    const alFinal = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    let actual = 0;
    secciones.forEach((s, i) => { if (s.getBoundingClientRect().top <= innerHeight * 0.35) actual = i; });
    if (alFinal) actual = secciones.length - 1;
    if (actual === previo) return;
    moverMarcador(actual);
    enlaces.forEach((a, i) => {
      if (i === actual && i > 0) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  }
  const pedir = () => { pedido ||= requestAnimationFrame(marcar); };
  const menu = document.querySelector(".menu");
  const recolocar = () => {
    // Con letra ampliada el menú ocupa dos filas: las secciones se detienen debajo de él.
    const alto = menu.offsetHeight, raiz = document.documentElement.style;
    if (alto > 66) raiz.setProperty("--barra", `${alto + 10}px`);
    else raiz.removeProperty("--barra");
    moverMarcador(previo);
    pedir();
  };
  addEventListener("scroll", pedir, { passive: true });
  new ResizeObserver(recolocar).observe(menu);
  marcar();
})();

// Formulario de contacto.
// Envía los datos en JSON a /api/contacto (api/contacto.js), que manda el correo con Resend.
// El destinatario y la clave están en el servidor, nunca aquí.
(() => {
  const formulario = document.querySelector(".formulario");
  if (!formulario) return;
  const boton = formulario.querySelector("button");
  const estado = formulario.querySelector(".formulario-estado");
  const campos = [...formulario.querySelectorAll(".campo input, .campo textarea")];
  const trampa = formulario.elements.sitio;
  const etiqueta = boton.querySelector(".boton-texto");
  const cara = document.querySelector(".cara-contacto");
  const textoBoton = etiqueta.textContent;
  const vacio = {
    nombre: "Escribe tu nombre.",
    correo: "Escribe tu correo para poder responderte.",
    solicitud: "Cuéntame qué necesitas.",
  };
  let enviando = false;
  let id = ""; // Identifica el mensaje: reintentarlo sin cambios no lo duplica.
  formulario.noValidate = true;

  // Un leve desenfoque une los dos textos, en vez de verse un cambio brusco.
  function rotular(texto) {
    etiqueta.textContent = texto;
    etiqueta.animate([{ opacity: 0.4, filter: "blur(2px)" }, { opacity: 1, filter: "blur(0)" }], { duration: 200, easing: "ease" });
  }

  function avisar(texto) {
    const aviso = document.createElement("span");
    aviso.textContent = texto;
    estado.replaceChildren(aviso);
    estado.scrollIntoView({ block: "nearest" }); // En el celular puede quedar bajo el borde.
  }

  // El personaje celebra el envío o niega con la cabeza si falla.
  function reaccionar(bien) {
    if (calma) return;
    cara.animate(bien
      ? [{ transform: "none", easing: "cubic-bezier(.23, 1, .32, 1)" }, { transform: "translateY(-9%)", easing: "cubic-bezier(.55, 0, .8, .4)" }, { transform: "none", easing: "cubic-bezier(.23, 1, .32, 1)" }, { transform: "translateY(-3%)", easing: "cubic-bezier(.55, 0, .8, .4)" }, { transform: "none" }]
      : [{ transform: "none" }, { transform: "translateX(-3%) rotate(-2deg)" }, { transform: "translateX(3%) rotate(2deg)" }, { transform: "translateX(-1.5%) rotate(-1deg)" }, { transform: "none" }],
    { duration: bien ? 620 : 420, easing: bien ? "linear" : "ease-in-out" });
  }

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
    id = "";
    if (campo.hasAttribute("aria-invalid")) validar(campo);
  }));

  formulario.addEventListener("submit", async evento => {
    evento.preventDefault();
    if (enviando) return;
    estado.replaceChildren();
    const errores = campos.filter(campo => !validar(campo));
    if (errores.length) return errores[0].focus();

    enviando = true;
    id ||= crypto.randomUUID?.() ?? "";
    boton.setAttribute("aria-disabled", "true");
    boton.style.width = `${boton.offsetWidth}px`; // El botón no cambia de tamaño con el texto.
    rotular("Enviando…");
    try {
      const respuesta = await fetch(formulario.action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(campos.map(c => [c.name, c.value.trim()])), sitio: trampa.value, id }),
        signal: AbortSignal.timeout(15000),
      });
      if (!respuesta.ok) throw new Error(`Respuesta ${respuesta.status}`);
      formulario.reset();
      id = "";
      avisar("Solicitud enviada. Te responderé al correo que escribiste.");
      reaccionar(true);
    } catch {
      avisar("La solicitud no se envió. Tus datos siguen aquí; vuelve a intentarlo en unos minutos.");
      reaccionar(false);
    } finally {
      enviando = false;
      boton.removeAttribute("aria-disabled");
      rotular(textoBoton);
      boton.style.width = "";
    }
  });
})();
