# Diagnóstico técnico

## Revisión del 30 de diciembre de 2026

El [informe de entrega](release-2026-12-30.md) y la [guía de Checkout Pro](mercado-pago-setup.md) sustituyen las instrucciones del diagnóstico inicial para cobros, activación y webhooks. La instalación de Neon se consultó en modo de solo lectura. Sigue pendiente migrar a la versión 14. En la cuenta conectada se verificó al vendedor mexicano, sin permiso demostrado para crear órdenes manuales. Las pruebas locales usan PostgreSQL temporal y un proveedor simulado.

## Archivo histórico del 16 de diciembre de 2026

El repositorio empezó en main, sin cambios locales. Se revisaron la aplicación, las 12 migraciones existentes, los scripts y las pruebas. La consulta de Neon fue de solo lectura y se limitó a configuración y catálogo. No se migró la instalación conectada.

| Área | Evidencia y situación inicial | Cambio o requisito |
| --- | --- | --- |
| Plataforma | Next.js 16 App Router, React 19, TypeScript, Tailwind y CSS del sitio, Prisma 7 con adaptador pg, R2 y Vercel. scripts/load-env.mjs ya carga .env y el .env.local existente. Este último aporta DATABASE_SCHEMA=estilo. | Se conservan cargador, rutas y credenciales. La tabla de migraciones de estilo indicaba 12 migraciones terminadas. |
| Ubicación | src/lib/brand.ts y la dirección persistida tenían el domicilio anterior. La página de inicio condicionaba los datos estructurados al código postal viejo. El importador podía recuperar otra liga. | La migración 13 actualiza únicamente el perfil 1 y frases antiguas conocidas. BusinessSettings es la fuente operativa. brand aporta valores iniciales y respaldo. El mapa, pie, reseña, privacidad, ficha, avisos y calendarios usan el perfil. No hay correos transaccionales. |
| Agenda | bookings.ts, schedule.ts, rules.ts y db.ts ya validaban horarios, duración, disponibilidad, anticipación, excepciones y capacidad. Existían bloqueo transaccional común y exclusión GiST por barbero con márgenes. | Se conservan el apartado de 15 minutos configurado y los precios congelados. Se protege también la misma cita enviada desde dos pestañas. |
| Cobro | Agenda pública y cobro en local habilitados. Pago por internet desactivado. Todos los servicios reservables activos consultados tenían IN_SHOP explícito. payments.ts generaba preferencias de Checkout Pro y usaba la API anterior. Faltaban Public Key, credenciales locales, Brick y recuperación de órdenes. | Los cobros nuevos se procesan por Orders. Solo se conservan consultas y devoluciones de pagos históricos en su API original. Los pagos de demostración siguen aislados. Configurar las credenciales y cambiar manualmente los servicios elegibles. |
| Integridad | La firma antigua solo aceptaba números. La conciliación diaria revisaba como máximo tres intentos con preferencia y de menos de 48 horas. | Eventos durables, verificación de órdenes, conciliación por referencia, más visibilidad administrativa y confirmación explícita de devoluciones. |
| Avisos | Enlaces de contacto, sin consentimiento registrado, colas ni credenciales de Meta. vercel.json programaba mantenimiento diario. CRON_SECRET local estaba vacío. | Cola en PostgreSQL, consentimiento por cita, baja, plantillas, reintentos, eventos de entrega y verificación de integración. Falta conectar Meta y el programador. |
| Administración | Autenticación, sesiones, catálogo, horarios, cobro en efectivo, agenda, reportes y controles de cancelación y reprogramación operaban en /admin. | Las mismas páginas muestran órdenes, intentos, revisión, historial, reembolsos y avisos. No se introducen cuentas de cliente. |

El proyecto local está vinculado a Vercel. La sesión de su CLI no permitió consultar el plan ni el dominio de producción. No se infirieron permisos de los proveedores a partir de las dependencias instaladas. Se verificó la lectura de una imagen existente mediante R2 y HTTPS público sin modificar el bucket.

Consultar [ciclo de la cita](booking-lifecycle.md), [Mercado Pago](mercado-pago-setup.md), [WhatsApp](whatsapp-setup.md) y [activación, costos y pruebas](production-readiness.md).
