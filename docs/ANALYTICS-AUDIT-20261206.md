# OGP · Revisión analítica del Instrumento de Comunicación (2026-12-06)

Base 8937c646c4d8c5867eb16f71e35a44e69e2e3ff5; revisión delimitada, sin cambio de titularidad OCP. Directorio central accesible desactualizado: persistencia canónica de Normalidad no certificada.

## Evidencia anterior a cualquier reparación
- Supabase analytics_events: 165 filas (11 page_view, 9 session_start, 145 engagement); todas de /otrogranprograma/; 7 UUID de navegador distintos entre vistas, no personas certificadas. Vistas del QR: 0 registradas. Última vista: 2026-10-07 23:21:47.801591 UTC; último evento: 2026-10-10 17:04:50.452809 UTC.
- PR #26 había integrado inicio y aviso/opt-out. index.html y comunicacion/index.html de main carecen de ambos scripts. No hay contador público visible; el panel admin contiene contador global, no separado por QR.
- Edge ogp-analytics ACTIVE v2: normaliza y guarda evento básico, pierde scroll_depth, active_seconds, CTA y conversión específicos; GA4 se intenta incluso sin consentimiento de marketing si hay secretos. El proveedor externo no se activa en esta reparación.
- github_traffic_daily: 0 filas; collector ACTIVE v2, pg_cron/pg_net ausentes. No confundir tráfico del repositorio con visitas web. Credenciales y programación no acreditadas.
- Comentarios: 0 filas. No equivale a cero lectores. No se recuperan visitas históricas inexistentes en la fuente.
- RLS en tablas analíticas; lectura de eventos reservada al administrador. Los UUID no son personas. Origen HTTP y límite local no garantizan tráfico humano; no atribuir autenticidad a todos los registros.

## Candidato
Restaurar integración first-party del PR #26, QR y portada. Mantener oposición, señales de privacidad del navegador, no telemetría desde entornos QA. Detalle de eventos permitido y minimizado, sin mensajes ni datos de contacto; navegación enmarcada no duplica las vistas. Contador QR agregado en panel privado, no pública identificación. SQL separado, sin borrar histórico. Pruebas con intercepción integral de peticiones; no contaminar métricas de producción.

## Orden de corte
1. QA y revisión de candidato; no publicar si falla.
2. Ejecutar ANALYTICS-RECONNECT.sql con revisión transaccional, probar RLS y agregados sin conservar fixtures. Desplegar Edge Function exacta del candidato; confirmar versión, CORS, rechazo sin consentimiento y ausencia de datos ficticios.
3. Integrar PR, verificar despliegue Pages y assets reales, confirmar capturas auténticas posteriores a la reconexión.
4. Pendientes de alcance existente: retención/ARCO formal, fuente GitHub Traffic y atribución agregada, prueba de navegación real no simulada. No activar GA4 sin autorización y base apropiada.
