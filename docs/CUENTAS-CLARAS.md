# Cuentas claras · implementación activa

## Principio rector

Cada ingreso y gasto publicado debe ser trazable. Avisos, compromisos, dinero recibido, saldo del libro y saldo bancario son cosas distintas. Se muestran los pendientes sin inventar comprobaciones.

## Archivos activos

- `libro-publico.json`: única fuente financiera activa.
- `transparencia.html`: consulta, filtros, detalle de movimientos, necesidades, condiciones de igualación, exportación y cotejo.
- `index.html` y `comunicacion/index.html`: incrustan el mismo instrumento; `assets/js/cuentas-plan.js` calcula la planificación y distribución sin crear una segunda fuente.

Los archivos financieros anteriores bajo `assets/data/` se conservan para la página histórica, no como fuentes activas paralelas.

## Datos y trazabilidad

Ingresos y egresos contienen identificador, fecha y monto en centavos. Origen, destino, concepto, necesidad y comprobante se publican cuando constan. No se infieren asignaciones entre aportes y gastos. `asignaciones` vincula identificadores de ingresos y egresos con un importe en centavos; los acumulados no pueden superar sus movimientos. Una asignación inválida bloquea la presentación del libro.

Las correcciones identifican el movimiento, fecha y motivo. No se reemplaza silenciosamente la historia. El repositorio ofrece versiones consultables, pero no es inmutable ni constituye una auditoría independiente.

## Verificación

- Confirmar un ingreso exige contraste bancario o recuento de efectivo por el responsable; el formulario solo prepara un correo.
- Los comprobantes se publican con datos personales ocultos. Su ausencia se muestra como pendiente.
- Una conciliación documenta periodo, saldo inicial y final, movimientos y diferencias. Hasta publicarla no se afirma que el saldo bancario esté verificado.
- JSON y CSV permiten descargar registros. La huella SHA-256 identifica los datos y el cotejo compara con el archivo de GitHub; ninguna de estas operaciones confirma por sí sola una transferencia.

## Igualación peso por peso

Antes de activar: aliado y compromiso escrito, fechas, límite, criterios de elegibilidad, orden y desempates, tratamiento de duplicados, devoluciones y excedentes. Se distinguen compromiso y dinero recibido. El simulador está separado del libro y nunca crea un movimiento.

Estado inicial: en preparación, sin aliado, periodo o límite confirmados. No hay promesa de duplicación vigente.

## Panorama y planificación (v3)

La vista principal tiene dos elementos: una meta de adquisición y los gastos recurrentes. El libro conserva una única fuente. En `necesidades`, cada elemento tiene `id`, `titulo`, `tipo` (recurrente/puntual), `estado` (prevista/activa/cumplida/cancelada) y `costo_centavos` (entero positivo o null). Las adquisiciones tienen `orden` (entero positivo único o null). La primera adquisición secuenciada que no esté cumplida o cancelada es la meta mostrada; si su financiación está cubierta, permanece hasta que el responsable confirme su cumplimiento. Las recurrentes activas permanecen visibles sin alterar la cola de adquisiciones.

Alimentación, cibercafé, transporte y salud son recurrentes activos. Salud es una categoría financiera general; no se publican datos clínicos. Si medicamentos se activa por separado, cada gasto debe clasificarse una sola vez. Medicamentos queda como categoría prevista, no como gasto declarado. Los insumos de impresión previos siguen en la planificación sin prioridad asignada. No hay precio ni meta activos inventados. El inicio de la recaudación sigue sin declarar (`periodo_recaudacion.inicio: null`).

### Registro y derivación

- Las nuevas aportaciones se registran una sola vez en `ingresos`, con `origen_tipo: "aportacion"`, `medio: "efectivo"` o `"transferencia"`, ID, fecha y monto en centavos. Requieren inicio del periodo declarado y fecha dentro del periodo. El código histórico `"limosna"` sigue admitido con su clasificación original y se distingue expresamente si aparece. No se reclasifican ayudas históricas.
- Una reserva de dinero para una adquisición secuenciada se registra en `reservas_meta` con `ingreso_id`, `necesidad_id` y `monto_centavos`. El contador de la meta aumenta al cargar el libro actualizado; no se asigna automáticamente el efectivo sin destino expreso.
- Al gastar, se registra el egreso y su necesidad y se usa la asignación existente ingreso-egreso. Si se gasta una reserva, reducirla en el mismo cambio del libro para no contar ese importe como reserva y pago a la vez. Una reserva no constituye gasto.
- Progreso de la meta = reserva vigente + pagos registrados vinculados a la necesidad. Se muestran ambos por separado, y también sus partes atribuibles a las aportaciones en efectivo (y ayudas históricas en efectivo, cuando existan). No se inventa la procedencia de un gasto.
- Cada ingreso puede financiar reservas y gastos hasta su importe; los gastos tampoco se sobreasignan. Las reservas no pueden superar el saldo registrado. Una inconsistencia bloquea la vista completa.
- Distribución del efectivo recibido = gasto recurrente vinculado + gasto de adquisición vinculado + reservas + otros gastos vinculados + efectivo sin asignación explícita. Las categorías recurrentes muestran su gasto total y la parte vinculada a efectivo recibido. Las transferencias se incluyen en el libro general, no en la distribución de efectivo.
- No existen captura pública, asignación automática arbitraria ni sincronización bancaria. Las altas de movimientos, reservas, cambios de secuencia y correcciones son responsabilidad del operador a través del único libro. La interfaz administrativa de captura y los reportes de trabajo no forman parte de esta entrega.
- Peso por peso se conserva en preparación como siguiente tarea; no se activa ni se modifica su lógica.

## Cuenta

La CLABE heredada es 072164011486478766, Banorte. Su titular sigue pendiente de confirmar. No debe alentarse una transferencia antes de confirmarlo. No se ofrece deducibilidad fiscal ni se presume una figura jurídica constituida.

## Operación responsable

Víctor Hugo Torres Méndez publica los movimientos confirmados y sus cortes. No existe sincronización automática con el banco ni edición pública de datos financieros. La transparencia no implica exponer identidad, referencias bancarias completas ni información sensible de aportantes.

## Presentación pública · 2026-12-06

Por decisión expresa del responsable, se utiliza la denominación conceptual **Servidor público freelancer**, con aclaración visible: iniciativa ciudadana independiente, sin cargo ni representación gubernamental. No se presenta como nombramiento, categoría jurídica oficial ni afiliación estatal. El QR y las rutas permanecen intactos. El panorama distingue meta de adquisición (fondo azul profundo, avance solo con meta y costo conocidos) de sostenimiento (fondo verde suave, gasto real por categoría). El reparto del efectivo se deriva de las asignaciones y reservas; no se genera barra cuando no hay efectivo. La presentación funciona directamente y dentro de Normalidad.

La denominación de nuevas ayudas comunicadas es aportación voluntaria. Se conserva la distinción histórica, sin atribuir un destino a fondos no asignados. Los anticipos, aportaciones propias, reembolsos, vida privada y aportaciones en especie requieren el tratamiento contable acordado en la siguiente ampliación; no se introducen como nuevos tipos de movimientos en esta entrega de presentación. La captura administrativa y los reportes de sesiones permanecen pendientes. Peso por peso queda inactivo.
