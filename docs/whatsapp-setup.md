# WhatsApp Business Platform en México

## Cuenta y permisos

1. En [Meta Business Suite](https://business.facebook.com/) abre **Configuración → Información del portafolio comercial**. Verifica los datos de la empresa, seguridad y facturación. En [Meta for Developers](https://developers.facebook.com/apps/) crea o selecciona la app del negocio y agrega el caso de uso de WhatsApp. En **WhatsApp → Configuración de la API** elige la cuenta de prueba, el número remitente y únicamente destinatarios de prueba verificados y autorizados. [Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview).
2. Para un número existente de WhatsApp Business, confirma elegibilidad y disponibilidad de [coexistencia mediante Embedded Signup](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/). Puede depender de la cuenta y del proveedor que realiza la incorporación. No elimines la cuenta, no desconectes la app y no migres el número sin revisar historial, dispositivos y continuidad con Humberto. La alternativa directa es un número dedicado.
3. En **WhatsApp Manager → Herramientas de la cuenta → Números de teléfono → Agregar número**, valida el nombre visible y el código por llamada o SMS. Configura la verificación en dos pasos y completa el registro del número para Cloud API. Si el flujo solicita registro vía API, usa [Register](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account-to-number-current-status/register/) con el identificador del número y el PIN privado. Verifica que aparezca conectado.
4. En **Configuración de la API** toma el identificador de cuenta y de número. En **Configuración del negocio → Usuarios → Usuarios del sistema**, asigna la app y cuenta de WhatsApp necesarias al usuario de sistema y genera un token para esa app con whatsapp_business_messaging y whatsapp_business_management. Limita permisos, vigencia y acceso. Usa el token temporal solo en pruebas.
5. En **Configuración de la app → Básica** obtén el secreto de la app. Genera por separado una clave aleatoria de verificación de al menos 32 caracteres y otra para cron. Configura en Vercel los valores de la tabla y vuelve a desplegar en el entorno correcto. Mantén apagados los dos interruptores del panel del salón hasta completar la validación.

| Variable | Valor requerido |
| --- | --- |
| WHATSAPP_ENABLED | true solo para conectar el entorno elegido |
| WHATSAPP_API_VERSION | v27.0 o versión compatible verificada con la app |
| WHATSAPP_ACCESS_TOKEN | Token del usuario de sistema |
| WHATSAPP_PHONE_NUMBER_ID | Phone Number ID del remitente |
| WHATSAPP_BUSINESS_ACCOUNT_ID | ID de la cuenta de WhatsApp Business |
| WHATSAPP_APP_SECRET | Secreto de la app en Meta |
| WHATSAPP_WEBHOOK_VERIFY_TOKEN | Clave de verificación generada por el negocio |
| CRON_SECRET | Clave privada independiente, 32 caracteres o más |

## Webhook y plantillas

En **WhatsApp → Configuración → Webhooks → Editar** pega `https://<dominio>/api/whatsapp/webhook` y el valor privado de WHATSAPP_WEBHOOK_VERIFY_TOKEN. En **Verificar y guardar** espera la validación GET. Suscribe el campo **messages** de **whatsapp_business_account** y confirma que la app esté suscrita a la cuenta correcta en /{WABA_ID}/subscribed_apps. El POST verifica X-Hub-Signature-256 sobre los bytes originales, la cuenta y el remitente. Los estados se verifican en **Citas → folio → Avisos por WhatsApp**. [Documentación de webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview/).

El archivo [whatsapp-templates.json](whatsapp-templates.json) contiene los ocho cuerpos, variables por posición, ejemplos y botones. example.org identifica el dominio de ejemplo. Para generar los objetos con el dominio del entorno, ejecuta `npx tsx scripts/whatsapp-templates.ts https://dominio-del-negocio.mx` sustituyendo el origen. El script imprime definiciones, sin enviarlas. En **WhatsApp Manager → Plantillas de mensajes → Crear plantilla** captura cada objeto como **Utilidad → Español (México)** y revisa nombre, variables, ejemplos y URL. También puedes enviar cada objeto individual al [endpoint de plantillas](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/) con un cliente autorizado. El botón de cita lleva un solo sufijo dinámico, el token privado. Nunca uses una cita real como ejemplo.

| Nombre | Variables en orden |
| --- | --- |
| eg_confirmed_v1 | Fecha, hora, servicio, total, pago, dirección |
| eg_reminder_v1 | Fecha, hora, servicio, liga al mapa |
| eg_moved_v1 | Fecha nueva, hora nueva, servicio |
| eg_cancelled_v1 | Fecha, hora, servicio |
| eg_paid_v1 | Folio, importe acumulado pagado |
| eg_refund_v1 | Folio, importe acumulado devuelto |
| eg_review_v1 | Folio |
| eg_business_v1 | Movimiento, folio, fecha, hora. Botón fijo al panel protegido. |

Los nombres están versionados en src/lib/templates.ts y no requieren variables adicionales. Categoría solicitada UTILITY e [idioma es_MX](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/supported-languages/). **No se ha verificado aprobación de ninguna plantilla.** Meta puede rechazar o reclasificar avisos internos. Espera aprobación y revisa la [política de WhatsApp](https://business.whatsapp.com/policy). En **Configuración → Verificar número y plantillas** consulta número y estados. Si no aparecen, revisa directamente el panel de Meta. Activa los avisos al equipo solo para destinatarios autorizados y después de verificar la plantilla interna.

## Programación y recuperación

- El programador debe hacer GET cada minuto a `https://<dominio>/api/jobs` con el encabezado Authorization de tipo Bearer y CRON_SECRET. En Vercel Pro o Enterprise, incorpora las entradas de **vercel.jobs.json** en **vercel.json** antes del despliegue autorizado. Conserva /api/maintenance. En **Project → Cron Jobs** comprueba la ejecución y sus registros. El archivo alternativo no se activa por sí solo. Los cron de Vercel corren en producción. Para probar Preview usa un programador de prueba o un cliente HTTP seguro. [Límites](https://vercel.com/docs/cron-jobs/usage-and-pricing) y [protección de cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs).
- En otro plan, emplea un programador HTTPS autorizado con encabezados privados. No pongas la clave en la URL. No uses dos programadores a la vez. El mantenimiento diario por sí solo no cubre avisos oportunos. PostgreSQL ya almacena la cola, por lo que no se requieren Queues, Workflows ni un proceso permanente.
- En **Configuración → Integraciones y avisos**, activa los dos públicos por separado. Configura 1440 y 120 minutos o hasta cuatro anticipaciones de 5 a 10080 minutos. Los cambios aplican a citas nuevas o reprogramadas. Si desactivas una anticipación, el trabajador descarta ese recordatorio. Haz una prueba completa con consentimiento y otra sin él, incluida una baja y una reprogramación.
- El trabajador reclama hasta 12 avisos por llamada, en grupos de cuatro. Revalida revisión, estado, teléfono, permisos y horario. Omite recordatorios con más de una hora de retraso. Usa una concesión de tres minutos y hasta cinco intentos con esperas de 1, 2, 4 y 8 minutos. Los errores permanentes requieren revisión. Ante respuestas perdidas, un acuse firmado puede recuperar el envío mediante el identificador de intento. Meta no garantiza entrega exactamente una vez si también se pierde el acuse.
- Para pausar, desmarca el público correspondiente en Configuración. Deja el webhook activo para las bajas y entregas. Para detener toda comunicación saliente inmediatamente, pausa el programador de avisos o desactiva WHATSAPP_ENABLED y vuelve a desplegar. En este último caso también se detienen los acuses y bajas entrantes. Revisa rezagos antes de reactivar. Corrige la causa y usa **Reintentar envío** solo cuando corresponda.
- Los teléfonos se guardan en E.164. Para México se adapta el destinatario de WhatsApp al formato 521 seguido de diez dígitos. Confirma recepción real con un número autorizado. También se admite baja por [identificador de usuario del negocio](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids/) cuando existe una entrega vinculada. Si no se puede vincular al remitente, atiende la solicitud por el enlace privado.
