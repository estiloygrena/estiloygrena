# Estilo y Greña · Lista de publicación y activación

El código se entrega en Git local. Publicar la aplicación y abrir los cobros son dos decisiones separadas. La cuenta aún requiere una compra en el entorno de prueba, la confirmación de que admite Checkout Pro vía Orders y un evento auténtico. No habilitar producción con los datos del simulador local.

## 1. Confirmar proyecto y variables

- [ ] Entrar al proyecto que administra www.estiloygrena.com en el equipo correcto de Vercel. El CLI local no pudo recuperar el proyecto vinculado. Evitar volver a vincular otro proyecto por error. Confirmar plan, dominio principal con www y redirección 308 del dominio raíz.
- [ ] Next.js, directorio raíz del repositorio, Node 22.x, instalación `npm ci`, compilación `npm run build`, salida predeterminada. Habilitar las variables del sistema. Separar Production y Preview. No usar una copia de datos de clientes reales para probar.
- [ ] Comparar los nombres y valores esperados de abajo en Settings → Environment Variables. Las comprobaciones locales de formato y presencia no acreditan la configuración remota. Mantener en blanco el interruptor de ventas hasta la aceptación. Volver a compilar el ambiente tras cambiar variables.

| Variable | Production | Lo observado en los archivos locales |
| --- | --- | --- |
| NEXT_PUBLIC_APP_URL | `https://www.estiloygrena.com` sin ruta | Origen local distinto |
| DEMO_MODE | `false` | Desactivada |
| DATABASE_URL | URL privada de Neon con pool, base importada `neondb` | Presente y con pool |
| DATABASE_URL_UNPOOLED | Conexión privada directa sin -pooler, misma rama, base y rol | Apunta a la misma base pero también incluye el pool. El cargador de migración normaliza el host. Usar la URL directa de Neon en Vercel y al migrar. |
| DATABASE_SCHEMA | `estilo` | Coincide |
| AUTH_SECRET | Valor aleatorio privado, estable, al menos 32 caracteres | Presente, longitud suficiente |
| ADMIN_USERNAME | Usuario privado de la persona autorizada | Presente |
| ADMIN_PASSWORD | Contraseña privada, literal, máximo 128 caracteres | Presente |
| CRON_SECRET | Secreto independiente de 32 o más caracteres en servidor y programador | Ausente |
| MERCADO_PAGO_MODE | **`production`** exacto | Valor de producción. La aplicación lo rechaza fuera de Vercel Production. |
| MERCADO_PAGO_CHECKOUT | Vacío hasta autorización. Después `pro_orders` | Ausente, altas bloqueadas |
| MERCADO_PAGO_ACCESS_TOKEN | Token privado de la app del vendedor | Presente. Se verificó el vendedor por consulta. |
| MERCADO_PAGO_MERCHANT_ID | ID numérico privado del vendedor autenticado de México | Coincidió con /users/me |
| MERCADO_PAGO_WEBHOOK_SECRET | Firma privada del ambiente de la app | Presente, formato válido. Sin entrega real verificada. |
| MERCADO_PAGO_PUBLIC_KEY | Omitir en Checkout Pro por redirección | Ausente. No se necesita para el flujo nuevo. |
| R2_ACCOUNT_ID | ID privado de la cuenta Cloudflare | Presente |
| R2_ACCESS_KEY_ID | Clave privada restringida al bucket | Presente |
| R2_SECRET_ACCESS_KEY | Secreto asociado a la clave | Presente |
| R2_BUCKET_NAME | Bucket de medios del ambiente | Presente |
| R2_PUBLIC_BASE_URL | Origen HTTPS exclusivo de los medios, sin ruta | Presente. Se verificó la lectura de una imagen. |
| WHATSAPP_ENABLED | `false` hasta autorizar avisos por separado | Sin activación |
| WHATSAPP_API_VERSION | `v27.0` en el ejemplo del proyecto, confirmar compatibilidad en Meta antes de activar | Ausente |
| WHATSAPP_PHONE_NUMBER_ID | ID privado del remitente, solo al habilitar avisos | Ausente |
| WHATSAPP_BUSINESS_ACCOUNT_ID | ID de la cuenta de WhatsApp Business | Ausente |
| WHATSAPP_ACCESS_TOKEN | Token privado de Meta | Ausente |
| WHATSAPP_APP_SECRET | Secreto de la aplicación de Meta | Ausente |
| WHATSAPP_WEBHOOK_VERIFY_TOKEN | Token de verificación propio de al menos 32 caracteres | Ausente |

Vercel proporciona `VERCEL=1`, `VERCEL_ENV=production`, `VERCEL_URL` y `VERCEL_PROJECT_PRODUCTION_URL`. Next.js gestiona NODE_ENV. No copiar VERCEL_OIDC_TOKEN, variables de Playwright, TEST_DATABASE_URL, DEMO_DATABASE_URL, DEMO_PORT ni variables ESTILO_* de simulación a Production. En Preview usar `VERCEL_ENV=preview` asignado por Vercel, base `estilo_preview`, origen HTTPS independiente, otro bucket, credenciales y secretos propios y `MERCADO_PAGO_MODE=sandbox`.

## 2. Verificar la aplicación y la firma

- [ ] En Tus integraciones → Somos Proceso comprobar la modalidad exacta **Checkout Pro vía Orders**. Si solo admite Preferencias, detener la activación. La lectura de órdenes no demuestra alta de órdenes manuales.
- [ ] En Webhooks, mantener exactamente **POST https://www.estiloygrena.com/webhooks** para Producción. En Prueba usar el dominio HTTPS de Preview con la misma ruta. Confirmar **Order (Mercado Pago)**, **Reclamos** y **Contracargos**. Conservar Pagos solo para Preferencias históricas si las hay. Mantener separados los secretos de cada ambiente y el webhook de Meta.
- [ ] En Preview verificar cuenta e identificación del vendedor mexicano. Completar el [procedimiento oficial de prueba](mercado-pago-setup.md) con credenciales de Prueba, la orden manual, el checkout_url de México y el cobro acreditado en MXN. Validar vigencia, métodos, rechazo, autenticación bancaria, interrupciones, notificación firmada, conciliación y reembolsos. Nunca reutilizar las credenciales reales para probar.
- [ ] Revisar Deployment Protection, WAF y rutas en el dominio exacto. Permitir la entrega sin login ni redirección. Sin firma válida se espera 401 al enviar el tipo y el ID adecuados. Con el simulador de la app se espera 200 tras persistir el evento. Una orden de prueba auténtica debe acreditar exactamente una vez. Conservar el alias /api/mercado-pago/webhook para operaciones previas. Nunca añadir una clave de bypass a la dirección.

## 3. Preparar la base y el programador

- [ ] Repetir el proceso primero en Preview. Revisar una copia restaurable de Neon antes de migrar Production. Confirmar que la sesión usa UTC y el esquema estilo, y que no se está modificando public. Confirmar con el negocio los campos de domicilio y enlaces del perfil 1 que cambia la migración 13.
- [ ] Desde la terminal del destino, revisar `npx prisma migrate status`. En la base conectada están aplicadas 12 migraciones. Solo después de la autorización ejecutar `npm run db:migrate` y repetir `npx prisma migrate status`. Confirmar `202612160013_orders_notifications` y `202612300014_checkout_pro`, sin errores ni cambios en los saldos anteriores. Evitar semillas, reset, db push, importación y db:init en la base existente.
- [ ] Programar GET /api/jobs cada minuto con `Authorization: Bearer <CRON_SECRET>`. En plan compatible, revisar e incorporar `vercel.jobs.json` al archivo activo antes del despliegue. En otro caso utilizar un programador HTTPS externo autorizado. Mantener GET /api/maintenance a las 09:25 UTC. El [procedimiento de Vercel](production-readiness.md) contiene ambos comandos. Validar respuestas 401 y 200 y comprobar ejecuciones durante varios minutos.

## 4. Publicar primero con ventas en línea cerradas

- [ ] Revisar los commits y autorizar la publicación por separado. En Production mantener vacío MERCADO_PAGO_CHECKOUT y desmarcado Habilitar Mercado Pago. Tras migrar, publicar la misma revisión aprobada. Verificar la carga del inicio, galería, precios, calendario, ubicación, panel, imágenes, términos y privacidad. Evitar crear citas reales en esta comprobación.
- [ ] Verificar el POST en la URL registrada con la herramienta del proveedor tras la autorización. En Configuración → Integraciones y avisos usar Verificar cuenta de cobro. Confirmar el vendedor correcto, la firma de Producción y ejecuciones de la cola. Verificar que reintentar por el alias no duplique el movimiento.
- [ ] Revisar Pagos → Conciliación. Escalar pendientes, revisión, discrepancias de moneda, pago tardío, duplicados, contracargos o devoluciones inconclusas. Un evento sin orden conocida puede provenir del simulador. Investigar sin marcar como pagada una cita de manera manual.

## 5. Habilitar por servicio

La lectura de la base encontró reservaciones y pago local habilitados, pago en línea apagado, política general IN_SHOP, vigencia de 15 minutos y sin anticipo definido. Las cinco políticas son individuales. El interruptor general por sí solo no cambia estas fichas.

| Servicio actual | Estado y siguiente paso |
| --- | --- |
| corte-alternativo | Precio y barbero activo. Se puede elegir la combinación autorizada. |
| corte-diseno | Precio y barbero activo. Se configura de forma independiente. |
| fleco | Precio y barbero activo. Respetar el mínimo del proveedor al elegir anticipo. |
| color-fantasia | Solo cotización, sin precio ni barbero asignado. Conservar así hasta contar con un precio, una duración acordada y personal asignado. |
| correccion-color | Solo cotización, sin precio ni barbero asignado. Aplican los mismos requisitos antes de permitir citas y cobros. |

1. Autorizar los importes, condiciones y primer servicio. Si se convierte una cotización en reservación, definir precio, duración y barbero activo, desmarcar Solo consulta o cotización y revisar horarios.
2. Para iniciar cobros, establecer `MERCADO_PAGO_CHECKOUT=pro_orders` en Production y volver a desplegar con autorización. Mantener el interruptor de administración apagado mientras se revisan las políticas.
3. En Servicios elegir la modalidad del servicio. Para solo pago local usar **Pago en barbería**. Para pago total elegir **Pago total en línea**. Para anticipo elegir **Anticipo fijo** en MXN o **Anticipo porcentual** de 1 a 100, con un valor autorizado. Al elegir anticipo, habilitar o deshabilitar **Ofrecer también pago total al elegir anticipo**. Para ofrecer pago local junto con cualquiera de los métodos en línea, marcar **Ofrecer también pago en barbería cuando esté habilitado**. Guardar cada servicio.
4. En Configuración conservar **Aceptar nuevas reservaciones en línea** y **Habilitar pago en barbería** según la política aprobada. Marcar **Habilitar Mercado Pago** y guardar. Verificar en Servicios qué opciones quedaron disponibles y consultar la reserva sin enviarla. El anticipo igual al precio se muestra una sola vez como total. El ejemplo del 30 % nunca se aplica automáticamente al catálogo.
5. Revisar con el equipo el primer cobro que el negocio autorice antes de extender la activación. El sitio muestra cobros, disputas, devoluciones y saldo en Citas. No cobrar de nuevo ante una operación incierta.

## 6. Descubrimiento y seguimiento

- [ ] Corregir en Google Business Profile el marcador del local anterior en Riberas del Río. Confirmar la entrada en Gral. Plutarco Elías Calles 312-2, La Fuente, 67154 Guadalupe, N.L., México. Actualizar el mapa integrado y comprobar el pie de página y las indicaciones.
- [ ] Verificar la [propiedad en Search Console](https://support.google.com/webmasters/answer/9008080?hl=es) del dominio estiloygrena.com por DNS o la propiedad de prefijo https://www.estiloygrena.com/. No modificar DNS ni usar tokens de verificación sin autorización.
- [ ] Comprobar https://www.estiloygrena.com/robots.txt y [enviar el sitemap](https://support.google.com/webmasters/answer/7451001?hl=es) https://www.estiloygrena.com/sitemap.xml desde la propiedad verificada. Inspeccionar inicio, servicios, corte, ubicación y calendario. Comprobar canonical reconocido, pruebas de resultados enriquecidos, exclusión de páginas privadas y errores de rastreo.
- [ ] Verificar que https://www.estiloygrena.com/images/estilo-y-grena.jpg responda directamente con JPEG 1200 × 630. Comprobar las vistas reales de WhatsApp, Facebook, X y Discord con URLs públicas. Revisar Core Web Vitals en campo cuando haya datos.

## 7. Detener cobros y revertir

1. Desmarcar Habilitar Mercado Pago en Configuración. Si no queda ningún servicio con método válido, pausar también nuevas reservas o mantener el pago en el local según lo autorizado. Vaciar MERCADO_PAGO_CHECKOUT para el siguiente despliegue compatible.
2. Mantener los secretos y el modo de Mercado Pago, las rutas de notificación, la conciliación por minuto, la administración y la base. Revisar órdenes que ya estaban abiertas hasta su vencimiento. Comprobar que desaparezcan las opciones en línea y que sigan llegando notificaciones.
3. No retirar migraciones ni volver a una versión incapaz de conciliar los intentos existentes. Usar una revisión compatible para corregir la falla. Ante daño de datos, restaurar en otra rama y conciliar el periodo posterior al respaldo. Registrar el incidente y comprobar que ninguna operación se duplicó. Toda devolución requiere confirmación expresa de una persona autorizada.
