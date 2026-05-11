/* ============================================
   CONFIGURACIÓN CENTRALIZADA
   Todos los valores configurables salen de aquí.
   ============================================ */
const CONFIG = {
    // Mano de obra
    manoObraHora: 2,

    // Valores por defecto eléctricos
    wattsDefault: 120,
    precioKwhDefault: 0.10,

    // Margen por defecto
    margenDefault: 40,

    // Depreciación por defecto
    precioImpresoraDefault: 800,
    vidaUtilDefault: 5000,

    // Mantenimiento dinámico según duración
    mantenimiento: {
        bajo:   { maxHoras: 5,        costoHora: 0.10 },
        medio:  { maxHoras: 20,       costoHora: 0.20 },
        alto:   { maxHoras: Infinity,  costoHora: 0.35 }
    },

    // Riesgo de fallo
    riesgo: {
        horas: {
            bajo:    { maxHoras: 5,        porcentaje: 0 },
            medio:   { maxHoras: 10,       porcentaje: 3 },
            alto:    { maxHoras: 20,       porcentaje: 5 },
            critico: { maxHoras: Infinity,  porcentaje: 8 }
        },
        complejidad: {
            baja:  0,
            media: 3,
            alta:  7
        },
        soportesExtra: 2
    },

    // Pintura según tamaño
    pintura: {
        pequeno:  { min: 5,   max: 9,        costo: 1 },
        mediano:  { min: 10,  max: 19,       costo: 2 },
        grande:   { min: 20,  max: Infinity,  costo: 3 }
    },

    // Materiales con precios por defecto
    materiales: {
        fdm: {
            'PLA':             { precio: 22, unidad: 'kg' },
            'PLA+':            { precio: 28, unidad: 'kg' },
            'PETG':            { precio: 26, unidad: 'kg' },
            'ABS':             { precio: 24, unidad: 'kg' },
            'TPU':             { precio: 32, unidad: 'kg' },
            'Nylon':           { precio: 45, unidad: 'kg' },
            'Carbon Fiber':    { precio: 55, unidad: 'kg' }
        },
        sla: {
            'Resina estándar':        { precio: 40, unidad: 'L' },
            'Resina traslucida':      { precio: 60, unidad: 'L' },
            'Resina flexible':        { precio: 80, unidad: 'L' },
            'Resina lavable al agua': { precio: 40, unidad: 'L' }
        }
    },

    // Colores para cada componente en visualizaciones
    colores: {
        material:       '#f97316',
        electricidad:   '#eab308',
        depreciacion:   '#06b6d4',
        manoObra:       '#22c55e',
        mantenimiento:  '#14b8a6',
        riesgo:         '#ef4444',
        pintura:        '#ec4899'
    }
};


/* ============================================
   ESTADO DE LA APLICACIÓN
   ============================================ */
const estado = {
    tipoImpresion: 'fdm',   // 'fdm' o 'sla'
    soportes: false,
    pintado: false
};


/* ============================================
   FUNCIONES DE CÁLCULO (MODULARES)
   Cada función tiene una única responsabilidad.
   ============================================ */

/**
 * Calcula el costo del material utilizado.
 * Convierte gramos a kilogramos automáticamente.
 */
function calcularMaterial(datos) {
    const { gramos, precioMaterial } = datos;
    const kilogramos = gramos / 1000;
    return kilogramos * precioMaterial;
}

/**
 * Calcula el costo eléctrico de la impresión.
 * Convierte watts a kilowatts automáticamente.
 */
function calcularElectricidad(datos) {
    const { horas, watts, precioKwh } = datos;
    const kilowatts = watts / 1000;
    return (kilowatts * horas) * precioKwh;
}

/**
 * Calcula la depreciación de la impresora.
 * Costo por hora = precioImpresora / vidaUtilHoras
 */
function calcularDepreciacion(datos) {
    const { horas, precioImpresora, vidaUtilHoras } = datos;
    if (vidaUtilHoras <= 0) return 0;
    const costoHoraMaquina = precioImpresora / vidaUtilHoras;
    return costoHoraMaquina * horas;
}

/**
 * Calcula el costo de mano de obra.
 * Tarifa fija configurada en CONFIG.manoObraHora.
 */
function calcularManoObra(datos) {
    const { horasManoObra } = datos;
    return horasManoObra * CONFIG.manoObraHora;
}

/**
 * Calcula el costo de mantenimiento dinámico.
 * El costo por hora aumenta según la duración de la impresión.
 */
function calcularMantenimiento(datos) {
    const { horas } = datos;
    const m = CONFIG.mantenimiento;
    let costoHora;

    if (horas < m.bajo.maxHoras) {
        costoHora = m.bajo.costoHora;
    } else if (horas < m.medio.maxHoras) {
        costoHora = m.medio.costoHora;
    } else {
        costoHora = m.alto.costoHora;
    }

    return horas * costoHora;
}

/**
 * Calcula el costo por riesgo de fallo.
 * Se aplica un porcentaje sobre los costos parciales
 * (material + electricidad + depreciación).
 * El porcentaje sube según horas, complejidad y soportes.
 */
function calcularRiesgo(datos) {
    const { horas, complejidad, tieneSoportes, costoParcial } = datos;
    const r = CONFIG.riesgo;
    let porcentaje = 0;

    // Factor por duración
    const nivelesHoras = r.horas;
    if (horas < nivelesHoras.bajo.maxHoras) {
        porcentaje += nivelesHoras.bajo.porcentaje;
    } else if (horas < nivelesHoras.medio.maxHoras) {
        porcentaje += nivelesHoras.medio.porcentaje;
    } else if (horas < nivelesHoras.alto.maxHoras) {
        porcentaje += nivelesHoras.alto.porcentaje;
    } else {
        porcentaje += nivelesHoras.critico.porcentaje;
    }

    // Factor por complejidad
    porcentaje += r.complejidad[complejidad] || 0;

    // Factor por soportes
    if (tieneSoportes) {
        porcentaje += r.soportesExtra;
    }

    return costoParcial * (porcentaje / 100);
}

/**
 * Calcula el costo de pintura según el tamaño de la pieza.
 * Retorna 0 si la pieza no será pintada.
 */
function calcularPintura(datos) {
    const { pintado, tamanoCm } = datos;
    if (!pintado) return 0;

    const p = CONFIG.pintura;
    if (tamanoCm >= p.grande.min) return p.grande.costo;
    if (tamanoCm >= p.mediano.min) return p.mediano.costo;
    if (tamanoCm >= p.pequeno.min) return p.pequeno.costo;
    return 0;
}

/**
 * Calcula el costo total de producción.
 * Llama internamente a cada función de cálculo individual.
 * Retorna un objeto con el desglose completo.
 */
function calcularCostoTotal(impresion) {
    const material = calcularMaterial(impresion);
    const electricidad = calcularElectricidad(impresion);
    const depreciacion = calcularDepreciacion(impresion);
    const manoObra = calcularManoObra(impresion);
    const mantenimiento = calcularMantenimiento(impresion);

    // El riesgo se calcula sobre los costos directamente afectados por un fallo
    const costoParcial = material + electricidad + depreciacion;
    const riesgo = calcularRiesgo({
        ...impresion,
        costoParcial
    });

    const pintura = calcularPintura(impresion);

    const costoTotal = material + electricidad + depreciacion + manoObra + mantenimiento + riesgo + pintura;

    return {
        material,
        electricidad,
        depreciacion,
        manoObra,
        mantenimiento,
        riesgo,
        pintura,
        costoTotal
    };
}

/**
 * Calcula el precio de venta aplicando el margen de ganancia.
 */
function calcularPrecioVenta(costoTotal, margen) {
    return costoTotal * (1 + margen / 100);
}


/* ============================================
   UTILIDADES
   ============================================ */

/** Formatea un número como moneda */
function formatCurrency(valor) {
    return '$' + valor.toFixed(2);
}

/** Anima un valor numérico en un elemento del DOM */
function animarValor(elemento, valorFinal, duracion) {
    const valorInicial = 0;
    const inicio = performance.now();

    function actualizar(tiempoActual) {
        const transcurrido = tiempoActual - inicio;
        const progreso = Math.min(transcurrido / duracion, 1);
        // Ease out cúbico
        const suavizado = 1 - Math.pow(1 - progreso, 3);
        const valorActual = valorInicial + (valorFinal - valorInicial) * suavizado;
        elemento.textContent = formatCurrency(valorActual);

        if (progreso < 1) {
            requestAnimationFrame(actualizar);
        }
    }

    requestAnimationFrame(actualizar);
}


/* ============================================
   GESTIÓN DEL FORMULARIO
   ============================================ */

/** Obtiene los datos del formulario y los devuelve como objeto */
function obtenerDatosFormulario() {
    return {
        tipoMaterial:   estado.tipoImpresion,
        gramos:         parseFloat(document.getElementById('gramos').value) || 0,
        horas:          parseFloat(document.getElementById('horas').value) || 0,
        tamanoCm:       parseFloat(document.getElementById('tamano').value) || 0,
        precioMaterial: parseFloat(document.getElementById('precio-material').value) || 0,
        watts:          parseFloat(document.getElementById('watts').value) || CONFIG.wattsDefault,
        precioKwh:      parseFloat(document.getElementById('precio-kwh').value) || CONFIG.precioKwhDefault,
        precioImpresora:parseFloat(document.getElementById('precio-impresora').value) || CONFIG.precioImpresoraDefault,
        vidaUtilHoras:  parseFloat(document.getElementById('vida-util').value) || CONFIG.vidaUtilDefault,
        margen:         parseFloat(document.getElementById('margen').value) || CONFIG.margenDefault,
        complejidad:    document.querySelector('input[name="complejidad"]:checked').value,
        tieneSoportes:  estado.soportes,
        pintado:        estado.pintado,
        horasManoObra:  parseFloat(document.getElementById('horas-mano-obra').value) || 0
    };
}

/** Valida los datos del formulario. Retorna array de errores */
function validarFormulario(datos) {
    const errores = [];

    if (!datos.gramos || datos.gramos <= 0) {
        errores.push({ campo: 'gramos', mensaje: 'Ingresa el peso en gramos' });
    }
    if (!datos.horas || datos.horas <= 0) {
        errores.push({ campo: 'horas', mensaje: 'Ingresa las horas de impresión' });
    }
    if (!datos.precioMaterial || datos.precioMaterial <= 0) {
        errores.push({ campo: 'precio-material', mensaje: 'Ingresa el precio del material' });
    }
    if (datos.pintado && (!datos.tamanoCm || datos.tamanoCm <= 0)) {
        errores.push({ campo: 'tamano', mensaje: 'Ingresa el tamaño para calcular pintura' });
    }

    return errores;
}

/** Muestra errores de validación inline */
function mostrarErrores(errores) {
    limpiarErrores();
    errores.forEach(function(error) {
        const input = document.getElementById(error.campo);
        if (input) {
            input.classList.add('error');
            const msg = document.createElement('span');
            msg.className = 'error-message';
            msg.textContent = error.mensaje;
            input.parentNode.appendChild(msg);
        }
    });
}

/** Elimina todos los mensajes de error inline */
function limpiarErrores() {
    document.querySelectorAll('.error-message').forEach(function(el) { el.remove(); });
    document.querySelectorAll('.error').forEach(function(el) { el.classList.remove('error'); });
}

/** Muestra una notificación toast */
function mostrarNotificacion(mensaje, tipo) {
    // Eliminar toast existente si lo hay
    const toastExistente = document.querySelector('.toast');
    if (toastExistente) toastExistente.remove();

    const toast = document.createElement('div');
    toast.className = 'toast toast-' + tipo;
    toast.innerHTML = '<span class="toast-icon">!</span><span>' + mensaje + '</span>';
    document.body.appendChild(toast);

    setTimeout(function() {
        if (toast.parentNode) toast.remove();
    }, 3000);
}


/* ============================================
   RENDERIZADO DE RESULTADOS
   ============================================ */

/** Muestra todos los resultados en el panel */
function mostrarResultados(desglose, precioFinal, margen) {
    const placeholder = document.getElementById('results-placeholder');
    const content = document.getElementById('results-content');

    // Ocultar placeholder, mostrar contenido
    placeholder.style.display = 'none';
    content.classList.add('visible');

    // Animar valores del resumen
    animarValor(document.getElementById('res-precio-final'), precioFinal, 600);
    animarValor(document.getElementById('res-costo-total'), desglose.costoTotal, 500);
    animarValor(document.getElementById('res-ganancia'), precioFinal - desglose.costoTotal, 500);

    // Componentes del desglose
    const componentes = ['material', 'electricidad', 'depreciacion', 'manoObra', 'mantenimiento', 'riesgo', 'pintura'];

    componentes.forEach(function(key) {
        const valor = desglose[key];
        const porcentaje = desglose.costoTotal > 0 ? (valor / desglose.costoTotal * 100) : 0;

        // Valor animado
        const valorEl = document.getElementById('res-' + key);
        if (valorEl) animarValor(valorEl, valor, 400);

        // Porcentaje
        const pctEl = document.getElementById('res-' + key + '-pct');
        if (pctEl) pctEl.textContent = porcentaje.toFixed(1) + '%';

        // Barra de progreso
        const barEl = document.getElementById('bar-' + key);
        if (barEl) {
            setTimeout(function() {
                barEl.style.width = porcentaje + '%';
            }, 100);
        }
    });

    // Renderizar barra de distribución
    renderizarDistribucion(desglose);

    // Scroll a resultados en móvil
    if (window.innerWidth <= 960) {
        setTimeout(function() {
            document.getElementById('results-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 200);
    }
}

/** Renderiza la barra de distribución de costos */
function renderizarDistribucion(desglose) {
    const bar = document.getElementById('distribution-bar');
    const legend = document.getElementById('distribution-legend');
    bar.innerHTML = '';
    legend.innerHTML = '';

    const componentes = [
        { key: 'material',       label: 'Material' },
        { key: 'electricidad',   label: 'Electricidad' },
        { key: 'depreciacion',   label: 'Depreciación' },
        { key: 'manoObra',       label: 'Mano de Obra' },
        { key: 'mantenimiento',  label: 'Mantenimiento' },
        { key: 'riesgo',         label: 'Riesgo' },
        { key: 'pintura',        label: 'Pintura' }
    ];

    const total = Math.max(desglose.costoTotal, 0.01);

    componentes.forEach(function(comp) {
        const valor = desglose[comp.key];
        const porcentaje = (valor / total) * 100;

        // Solo mostrar segmentos con valor > 0
        if (valor > 0) {
            const segment = document.createElement('div');
            segment.className = 'dist-segment';
            segment.style.width = porcentaje + '%';
            segment.style.background = CONFIG.colores[comp.key];
            segment.title = comp.label + ': ' + formatCurrency(valor) + ' (' + porcentaje.toFixed(1) + '%)';
            bar.appendChild(segment);
        }

        // Leyenda siempre visible
        const item = document.createElement('div');
        item.className = 'legend-item';
        item.innerHTML = '<span class="legend-dot" style="background:' + CONFIG.colores[comp.key] + '"></span>' + comp.label;
        legend.appendChild(item);
    });
}


/* ============================================
   GESTIÓN DE MATERIALES
   ============================================ */

/** Actualiza el dropdown de materiales según el tipo seleccionado */
function actualizarMateriales() {
    const select = document.getElementById('material');
    const materiales = CONFIG.materiales[estado.tipoImpresion];
    const unidadLabel = document.getElementById('unidad-label');

    // Limpiar opciones
    select.innerHTML = '';

    // Llenar con materiales del tipo seleccionado
    Object.keys(materiales).forEach(function(nombre) {
        const option = document.createElement('option');
        option.value = nombre;
        option.textContent = nombre;
        select.appendChild(option);
    });

    // Actualizar unidad en label
    const primeraUnidad = materiales[Object.keys(materiales)[0]].unidad;
    unidadLabel.textContent = '$/' + primeraUnidad;

    // Actualizar precio
    actualizarPrecioMaterial();
}

/** Actualiza el campo de precio según el material seleccionado */
function actualizarPrecioMaterial() {
    const select = document.getElementById('material');
    const inputPrecio = document.getElementById('precio-material');
    const unidadLabel = document.getElementById('unidad-label');
    const materialNombre = select.value;
    const materiales = CONFIG.materiales[estado.tipoImpresion];

    if (materiales[materialNombre]) {
        inputPrecio.value = materiales[materialNombre].precio;
        unidadLabel.textContent = '$/' + materiales[materialNombre].unidad;
    }
}

/** Actualiza el display del costo por hora de depreciación */
function actualizarCostoHoraDisplay() {
    const precio = parseFloat(document.getElementById('precio-impresora').value) || CONFIG.precioImpresoraDefault;
    const vida = parseFloat(document.getElementById('vida-util').value) || CONFIG.vidaUtilDefault;
    const costoHora = vida > 0 ? precio / vida : 0;
    document.getElementById('costo-hora-display').textContent = formatCurrency(costoHora) + '/h';
}


/* ============================================
   FUNCIÓN PRINCIPAL
   ============================================ */
function main() {
    limpiarErrores();

    // 1. Obtener datos del formulario
    const impresion = obtenerDatosFormulario();

    // 2. Validar
    const errores = validarFormulario(impresion);
    if (errores.length > 0) {
        mostrarErrores(errores);
        mostrarNotificacion('Completa los campos obligatorios', 'error');
        return;
    }

    // 3. Calcular costo total (desglose)
    const desglose = calcularCostoTotal(impresion);

    // 4. Calcular precio de venta
    const precioFinal = calcularPrecioVenta(desglose.costoTotal, impresion.margen);

    // 5. Mostrar resultados
    mostrarResultados(desglose, precioFinal, impresion.margen);
}


/* ============================================
   EVENT LISTENERS
   ============================================ */
document.addEventListener('DOMContentLoaded', function() {

    // Inicializar materiales
    actualizarMateriales();
    actualizarCostoHoraDisplay();

    // Toggle FDM / SLA
    document.querySelectorAll('.toggle-btn[data-type]').forEach(function(btn) {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.toggle-btn[data-type]').forEach(function(b) {
                b.classList.remove('active');
                b.setAttribute('aria-checked', 'false');
            });
            this.classList.add('active');
            this.setAttribute('aria-checked', 'true');
            estado.tipoImpresion = this.dataset.type;
            actualizarMateriales();
        });
    });

    // Cambio de material
    document.getElementById('material').addEventListener('change', actualizarPrecioMaterial);

    // Toggle opciones (soportes, pintado)
    document.querySelectorAll('.opt-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
            const field = this.dataset.field;
            const value = this.dataset.value;

            // Actualizar botones del mismo grupo
            document.querySelectorAll('.opt-btn[data-field="' + field + '"]').forEach(function(b) {
                b.classList.remove('active');
            });
            this.classList.add('active');

            // Actualizar estado
            estado[field] = (value === 'si');
        });
    });

    // Slider de margen
    const margenSlider = document.getElementById('margen');
    const margenDisplay = document.getElementById('margen-display');

    margenSlider.addEventListener('input', function() {
        margenDisplay.textContent = this.value;
        // Actualizar presets activos
        document.querySelectorAll('.preset-btn').forEach(function(btn) {
            btn.classList.toggle('active', btn.dataset.value === margenSlider.value);
        });
    });

    // Presets de margen
    document.querySelectorAll('.preset-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
            const valor = this.dataset.value;
            margenSlider.value = valor;
            margenDisplay.textContent = valor;
            document.querySelectorAll('.preset-btn').forEach(function(b) { b.classList.remove('active'); });
            this.classList.add('active');
        });
    });

    // Actualizar costo por hora de depreciación
    document.getElementById('precio-impresora').addEventListener('input', actualizarCostoHoraDisplay);
    document.getElementById('vida-util').addEventListener('input', actualizarCostoHoraDisplay);

    // Envío del formulario
    document.getElementById('calc-form').addEventListener('submit', function(e) {
        e.preventDefault();
        main();
    });

    // Botón limpiar
    document.getElementById('btn-reset').addEventListener('click', function() {
        // Restablecer formulario
        document.getElementById('calc-form').reset();

        // Restablecer estado
        estado.tipoImpresion = 'fdm';
        estado.soportes = false;
        estado.pintado = false;

        // Restablecer toggles visuales
        document.querySelectorAll('.toggle-btn[data-type]').forEach(function(b) {
            b.classList.remove('active');
            b.setAttribute('aria-checked', 'false');
        });
        document.querySelector('.toggle-btn[data-type="fdm"]').classList.add('active');
        document.querySelector('.toggle-btn[data-type="fdm"]').setAttribute('aria-checked', 'true');

        document.querySelectorAll('.opt-btn').forEach(function(b) { b.classList.remove('active'); });
        document.querySelectorAll('.opt-btn[data-value="no"]').forEach(function(b) { b.classList.add('active'); });

        document.querySelectorAll('.preset-btn').forEach(function(b) { b.classList.remove('active'); });
        document.querySelector('.preset-btn[data-value="40"]').classList.add('active');

        // Restablecer materiales y valores por defecto
        actualizarMateriales();
        actualizarCostoHoraDisplay();

        // Restablecer margen display
        margenDisplay.textContent = '40';

        // Ocultar resultados
        document.getElementById('results-placeholder').style.display = '';
        const content = document.getElementById('results-content');
        content.classList.remove('visible');

        // Restablecer barras
        document.querySelectorAll('.card-bar-fill').forEach(function(bar) {
            bar.style.width = '0';
        });

        limpiarErrores();
    });

    // Calcular al presionar Enter en cualquier campo numérico
    document.querySelectorAll('input[type="number"]').forEach(function(input) {
        input.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                main();
            }
        });
    });
});