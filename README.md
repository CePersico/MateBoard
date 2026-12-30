# MateBoard

Pizarra digital autónoma orientada a la docencia de matemáticas, diseñada como sitio web estático (**HTML + CSS + JS**).

## Funcionalidades principales

### Dibujo y herramientas
- **Barra superior agrupada con desplegables** (sin desbordamiento horizontal):
  - **Trazos:** lápiz, resaltador y puntero láser efímero.
  - **Geometría:** rectángulo, elipse, triángulo rectángulo, compás y flecha/segmento.
  - **Insertar:** plano cartesiano `XY`, pegar desde el portapapeles (`Ctrl + V`), subir imagen y cargar logos.
- **Estilo hecho a mano (*sketch*):** interruptor opcional para dar un trazo más natural a líneas y figuras.
- **Selección y edición:** selección para mover objetos, mano para desplazar el lienzo (`Espacio` o `H`), zoom con rueda o controles (`+/-` y restablecimiento al 100%), borrador y deshacer/rehacer (`Ctrl + Z` / `Ctrl + Y`).

### Geometría y precisión (ESO / Bachillerato)
- **Compás interactivo de 2 clics:** 1.er clic fija el centro y 2.º clic el radio, con guía punteada en tiempo real y opción para mostrar radio (`r`) o diámetro (`Ø`).
- **Cotas y medidas automáticas:** etiquetas opcionales en rectángulos (`ancho × alto`), flechas/segmentos (longitud), compás (`r` / `Ø`) y triángulo rectángulo (marca de ángulo recto, ángulo e hipotenusa).
- **Plano cartesiano `XY`:** inserta un sistema de ejes numerado (`-6` a `6`) con cuadrícula interna, movible y exportable.
- **Imán a cuadrícula (*snap to grid*):** encaja vértices, centros de compás y desplazamientos en nodos de `24px`.
- **Fondos configurables:** cuadrícula de líneas, puntos (*dots*) o lienzo liso.

### Gestión de clases y sesión
- **Múltiples páginas con pestañas:** crea, elimina, cambia y renombra páginas (doble clic sobre la pestaña). Cada página conserva sus trazos, zoom, desplazamiento, cuadrícula e historial.
- **Autoguardado local:** persiste el estado de la sesión (incluidas imágenes pegadas/subidas) en `localStorage` para recuperar el trabajo al recargar o cerrar el navegador.
- **Exportar / Importar `.json`:** guarda el proyecto editable completo para reabrirlo otro día o compartirlo con alumnos.
- **Exportación en alta resolución (PNG y PDF):** incluye el área completa dibujada, la cuadrícula y, opcionalmente, los logos del encabezado.
- **Panel izquierdo minimizable:** el panel de propiedades puede plegarse/expandirse y recuerda su estado en `localStorage`.

## Estructura del proyecto

```text
mateboard/
├── index.html        # Estructura e interfaz
├── styles.css        # Estilos, desplegables y vista de impresión
├── app.js            # Lógica de dibujo, geometría, guardado y exportación
├── favicon-mate.png  # Icono de pestaña
├── logo-izq.png      # Logo izquierdo del encabezado (opcional)
└── logo-der.png      # Logo derecho del encabezado (opcional)
```

Licencia
Uso educativo / personal.
