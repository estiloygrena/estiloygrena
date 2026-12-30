# Estilo y Greña · Operación de producción

El origen de producción es `https://www.estiloygrena.com`. Los informes de revisión local y sus capturas documentan la fase previa al lanzamiento. Consultar en Vercel el commit que tiene asignado el dominio antes de operar.

## Tareas y monitorización

En Hobby se mantiene `25 9 * * *` UTC para `/api/maintenance`. Vercel puede ejecutar la tarea en cualquier momento de esa hora. La limpieza modifica datos. No invocarla manualmente para probar la autenticación.

El trabajo por minuto se puede ejecutar con Node 22 o posterior en un equipo Linux que ya esté siempre encendido. Copiar [dispatch-jobs.mjs](../scripts/dispatch-jobs.mjs) en `/opt/estilo/`. Guardar solo `CRON_SECRET` con el mismo valor de Production en `/etc/estilo/jobs.env`, fuera del repositorio, legible únicamente por la cuenta ejecutora y con permiso 600. Usar el gestor de secretos del programador si lo tiene. Probar una ejecución con el usuario del programador y usar una única entrada de crontab.

```cron
* * * * * /usr/bin/flock -n /opt/estilo/jobs.lock /usr/bin/node --env-file=/etc/estilo/jobs.env /opt/estilo/dispatch-jobs.mjs
```

La cuenta debe poder abrir el archivo de bloqueo. Comprobar las rutas de Node y flock. Supervisar el código de salida, la ausencia de llamadas durante dos minutos, la cola y los casos en revisión. Confirmar en Vercel al menos dos respuestas 200 en minutos consecutivos. Si se cambia a un plan compatible, retirar el programador externo antes de usar [vercel.jobs.json](../vercel.jobs.json) como vercel.json. Mantener las ventas desactivadas hasta comprobar la cadencia.

## Prueba de firma sin escritura

Una vez confirmado que la versión publicada admite `ORDSIGNATURECHECK`, ejecutar `node scripts/check-webhook.mjs` con `CRON_SECRET` y `MERCADO_PAGO_WEBHOOK_SECRET` de Production inyectados de forma privada. La prueba utiliza exclusivamente el dominio canónico, rechaza redirecciones y espera 401 y luego 200 con cuerpo vacío y una cabecera específica. Valida la firma del servidor con una petición sintética autorizada por una segunda firma. No acredita la entrega desde el panel del proveedor. Los eventos normales siguen el procesamiento habitual.

## Activación y reversión

Seguir [la lista de activación](checklist-produccion.md) y [la guía de Mercado Pago](mercado-pago-setup.md). Dejar `MERCADO_PAGO_CHECKOUT` ausente en Production hasta la aceptación de Prueba, el cron operativo y la confirmación de la modalidad de la aplicación. Mantener las políticas del negocio y `WHATSAPP_ENABLED=false`.

Si falla una publicación, desactivar Mercado Pago en Configuración y revisar las citas y las órdenes abiertas. Usar Deployments → Instant Rollback sobre una versión compatible y verificar de nuevo el dominio y la base. Un rollback recupera las variables del despliegue antiguo. Antes de volver a encender funciones, revisar la clave de tareas, el interruptor de checkout y las rutas de notificación. Una vez aceptados cobros por Orders, conservar una versión que los concilie. Corregir hacia adelante cuando la anterior carezca de esa capacidad.

Conservar las migraciones aditivas. Ante daño de datos, pausar nuevas reservas, tomar una copia actual, restaurar el respaldo previo en otra base vacía y ejecutar las migraciones con conexión directa. Cotejar y recuperar las operaciones posteriores antes de cambiar conexiones. No usar reset, --clean ni restaurar sobre la base activa.
