# Cuentas Claras v4 — operación y fuente única

**Estado inicial real:** revisión 1 migrada sin movimientos, periodo no inaugurado, ninguna meta secuenciada ni campaña activa. Los ensayos son aislados y no son donaciones. El responsable elige el día real del periodo y cada publicación. No se importan ayudas anteriores.

## Uso
1. En `/admin/`, autentícate como administrador y abre Cuentas Claras.
2. Inaugura cuando corresponda; prepara y ordena necesidades y costos reales. El campo vacío de costo es desconocido.
3. Al empezar a trabajar registra corte (importe bruto recibido desde el corte anterior; 0 solo si se contó, pendiente si no se conoce) y sesión. Regulariza un corte pendiente solo por su importe atribuible no registrado. Al acabar, registra resultado, siguiente paso y minutos efectivos; vacío si no se midió. Interrumpida es un estado válido.
4. Registra aportación externa, propia definitiva, anticipo recuperable, gasto, reserva o liberación. Para gastos de caja se consumen primero reservas compatibles y luego ingresos libres compatibles del mismo medio por fecha e ID. El anticipo propio es gasto económico, no ingreso ni caja; el reembolso realmente efectuado usa caja y reduce el anticipo, sin duplicar gasto. No mezclar vida privada. Los destinos restringidos solo corresponden a condiciones realmente aceptadas.
5. Conciliación: cuenta efectivo o contrasta banco; puedes dejar un medio sin comprobar. Un movimiento posterior vuelve no vigente el cotejo. Una devolución real utiliza fondos libres del ingreso original y no es gasto; libera antes las reservas cuando corresponda. Una anulación corrige un error, no simula una devolución.
6. Revisa cifras y texto público, confirma explícitamente y publica. Se coteja la revisión y el ID de solicitud exactos. Si falla o queda incierto, no dupliques: reintenta la misma solicitud o actualiza y coteja. No se crean datos desde el panorama público.

## Cálculo
Importes en centavos enteros de MXN. Caja por medio = ingresos monetarios − gastos de caja − reembolsos − devoluciones. Disponible = caja − reservas. Gasto económico = gastos de caja + gastos por anticipo (sin sumar reembolso). Anticipos pendientes = gastos por anticipo − reembolsos. Cada peso externo se clasifica como gastos recurrentes, adquisición, reserva, sin asignar o devuelto; se distingue aporte propio definitivo y aliado. Aportes en especie no incrementan caja. No se publican datos clínicos, identificadores de donantes, localización precisa ni actividad privada.

## Peso por peso
Solo se configura con aliado real, autorización pública, compromiso acreditado, evidencia y condiciones. La igualdad es 1:1 hasta el límite acordado; el orden es fecha e identificador. Se excluyen aporte propio, igualación y ayudas no elegibles. Una devolución disminuye el devengo; un exceso de dinero ya recibido queda visible hasta su devolución real. El cierre/suspensión detiene elegibilidad posterior. No se anuncia ni se registra un compromiso ficticio. V4 admite una campaña con su historial; para nuevas campañas tras cerrar se requiere extensión explícita.

## Arquitectura y seguridad
La única fuente activa tras el cambio de interfaz es `public.ogp_finance_revisions` en el Supabase existente. Lectura pública, escritura administrativa autenticada, validación SQL autoritativa, revisiones consecutivas, ID de solicitud único, sin actualización/borrado del historial por cliente. `libro-publico.json` y `assets/data/libro-publico-v3-archivo.json` son antecedentes v3, no fuente activa ni respaldo silencioso. Si la fuente falla, no se simula saldo cero. Los CSV/JSON y huella corresponden a la revisión leída; no son auditoría bancaria. El historial de snapshots es público: **revisa antes de publicar**, una corrección no elimina la historia.

Migraciones reproducibles: `CUENTAS-CLARAS-V4.sql`, `CUENTAS-CLARAS-V4-HARDENING.sql`, `CUENTAS-CLARAS-V4-GUARD-FIX.sql`. No ejecutar nuevamente en la base existente. Modelo puro `assets/js/cuentas-ledger.js`, lector/publicador `assets/js/cuentas-ledger-client.js`, captura `admin/finance-admin.js`. Pruebas unitarias y Playwright sin credenciales reales; pruebas SQL transaccionales revertidas.

Capacidad v4: máximo 5,000 registros por colección y 1 MiB por snapshot; cuando se aproxime al límite, diseñar archivo/continuidad con evidencia, no eliminar historial. No hay pagos automáticos, verificación del titular bancario, certificación contable ni garantía fiscal. La CLABE no debe utilizarse hasta confirmar titularidad. No se modifica el QR ni se amplía la identidad a representación gubernamental.

## Moderación e interlocución
El comentario original se conserva. El responsable selecciona criterio y motivo interno, revisa hechos/opiniones y privacidad, y confirma la decisión humana. El procedimiento SQL `OGP-COMMENT-REVIEW-V1.sql` rechaza eliminar solo por discrepancia, pregunta o incertidumbre; impide publicar riesgo pendiente y exige comparación de estado y respuesta originales. El motivo queda en `admin_audit_log`, no en la vista pública. No se atribuye virtud, ideología o valor moral a la persona. El criterio general no sustituye ni publica el corpus moral privado del operador. Antes de retirar la vía directa de moderación anterior, verificar la entrega de la nueva consola.

La publicación Pages ejecuta `scripts/check-finance-public.cjs` sin credenciales privilegiadas: consulta anónima del último snapshot, valida el modelo y coteja activos entregados, sin escribir datos. Las ayudas en efectivo no se retrotraen ni se identifican donantes.
