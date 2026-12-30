# Estilo y Greña · Preparación para producción

**Actualización del 30 de diciembre de 2026.** La versión está probada en local. El proyecto vinculado de Vercel respondió 403 al consultar su configuración. Faltan confirmar el plan, la protección de despliegues, la ejecución por minuto y la entrega pública. Conservar las ventas en línea desactivadas hasta completar la certificación de la cuenta y obtener autorización. Ver el [informe de pruebas y evidencia](release-2026-12-30.md).

Consultar la [lista de publicación con las variables por ambiente y los cinco servicios](checklist-produccion.md) antes de iniciar.

## Vercel y servicios

1. En el proyecto correcto, revisar Settings → Domains. Usar `www.estiloygrena.com` como principal y redirigir el dominio raíz al principal. En Build and Deployment elegir Next.js, raíz del repositorio, Node.js 22.x, instalación `npm ci`, compilación `npm run build` y salida predeterminada. Mantener activas las variables del sistema. No ejecutar migraciones desde la compilación.
2. En Environment Variables separar Production y Preview según [.env.example](../.env.example). Definir `DEMO_MODE=false`, `AUTH_SECRET` aleatorio de al menos 32 caracteres, `ADMIN_USERNAME` y `ADMIN_PASSWORD` por ambiente. Respetar las credenciales de la instalación. Para pagos usar la [tabla de configuración y prueba de aceptación de Mercado Pago](mercado-pago-setup.md). El origen de Production es `NEXT_PUBLIC_APP_URL=https://www.estiloygrena.com`.
3. Seleccionar en Neon la misma rama, rol y base para `DATABASE_URL` con pool y `DATABASE_URL_UNPOOLED` directa. Usar `neondb` con `DATABASE_SCHEMA=estilo` en la instalación importada. Conservar el esquema public anterior. Usar una base separada `estilo_preview` en Preview con esquema estilo y datos ficticios. Comprobar UTC en la base y America/Monterrey en la agenda.
4. Configurar R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY y R2_PUBLIC_BASE_URL antes de compilar. Usar una clave restringida al bucket, un origen HTTPS sin ruta y otro bucket en Preview. Probar la carga y el recorte en Preview.
5. Mantener `WHATSAPP_ENABLED=false` durante certificación de pagos. Para activar avisos por separado, validar remitente, suscripción messages, plantillas y consentimiento conforme a la [guía de Meta](whatsapp-setup.md). El webhook de WhatsApp es GET y POST `/api/whatsapp/webhook`. Revisar permisos del equipo y clientes por separado.

## Migración controlada

Revisar el SQL y respaldar la base, el perfil 1 y los medios. Probar restauración en una rama separada. En una copia aislada verificar conteos de citas, saldos, historial y exclusión de horarios antes y después de la actualización. El entorno local tiene credenciales conectadas. Verificar el destino en una terminal privada antes de cualquier migración. Los comandos de pruebas usan su propia base temporal.

```sh
npm ci
npm run db:generate
npx playwright install chromium
npm run typecheck
npm run lint
npm run test:isolated
npm run test:isolated -- --browser
npm run test:e2e:demo
```

Para cada destino, primero Preview y posteriormente solo con autorización en Production, usar las dos URL y el esquema correctos. Ejecutar `npx prisma migrate status`. En la instalación auditada se esperan 12 migraciones aplicadas y dos pendientes. Detenerse ante otra diferencia y revisarla antes de continuar.

- [013](../prisma/migrations/202612160013_orders_notifications/migration.sql) añade órdenes, eventos, consentimiento y avisos. **Actualiza dirección, mapa, indicaciones y textos específicos del perfil 1**. Comparar con lo aprobado antes de aplicarla.
- [014](../prisma/migrations/202612300014_checkout_pro/migration.sql) añade la alternativa de pago total apagada por defecto, condiciones inmutables de cobro, referencia del proveedor, disputa e historial de cambios de servicio. Conserva intentos y políticas existentes.

Con el respaldo y la autorización correspondientes, ejecutar antes de publicar el código nuevo.

```sh
npm run db:migrate
npx prisma migrate status
```

Confirmar 14 migraciones en estilo, el perfil previsto y los conteos originales. En esta instalación evitar db:init, semillas, importación, db push y reset.

## Programación y monitoreo

El mantenimiento diario de [vercel.json](../vercel.json) ejecuta GET /api/maintenance a las 09:25 UTC. Mantenerlo. Para conciliar apartados y entregar avisos, configurar **un solo programador cada minuto** y una clave aleatoria CRON_SECRET distinta por ambiente con al menos 32 caracteres. Confirmar el [plan y la frecuencia admitida](https://vercel.com/docs/cron-jobs/usage-and-pricing) y la [autorización automática de Vercel](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

- Si el plan de producción permite intervalos de un minuto, incorporar [vercel.jobs.json](../vercel.jobs.json) tras comprobar que se conserva cualquier otra configuración. Revisar el cambio antes del despliegue autorizado y comprobar ambas tareas en Cron Jobs.

```powershell
Copy-Item -LiteralPath .\vercel.jobs.json -Destination .\vercel.json
git diff -- vercel.json
```

- Si el plan no admite esa frecuencia, o para ensayar en Preview, usar un programador HTTPS autorizado con `* * * * *` e inyectar CRON_SECRET y NEXT_PUBLIC_APP_URL desde su almacén seguro. Ejemplo para un runner de Node 22 con el origen del ambiente verificado. Desactivar trazas de peticiones y redirecciones. Este comando ejecuta trabajo real en el destino elegido.

```sh
node --input-type=module -e '
  const { CRON_SECRET: key, NEXT_PUBLIC_APP_URL: base } = process.env
  if (!key || key.length < 32 || !base || !base.startsWith("https://") || new URL(base).origin !== base) process.exit(2)
  const r = await fetch(base + "/api/jobs", {
    headers: { Authorization: "Bearer " + key }, redirect: "error", signal: AbortSignal.timeout(55000)
  })
  if (!r.ok) process.exit(1)
  const { released, events, orders, queued, review } = await r.json()
  console.log({ released, events, orders, queued, review })
'
```

Verificar 401 sin cabecera y 200 con ella. Alertar por ausencia de ejecuciones, errores 401/503, órdenes fallidas, crecimiento de queued o casos en review. Revisar en Pagos las diferencias de importe, abonos tardíos, disputas y reembolsos pendientes. Confirmar que se libera un apartado vencido y que se recupera una orden aunque se pierda el webhook. La consulta procesa hasta cinco órdenes vencidas y cuatro eventos pendientes por ejecución. Medir retrasos reales antes de ampliar ventas. Evitar registrar nombres, teléfonos, tokens privados, consultas de retorno, firmas o cuerpos del proveedor.

## Publicación y reversión

1. Con cobros cerrados, validar dominio, datos y enlaces del local, políticas de cambios y reembolsos, horarios, acceso administrativo y calendario. Probar reservas locales y las tres formas de pago con datos de prueba en Preview. Revisar robots, sitemap, imagen social y una URL inexistente. Confirmar con el simulador el POST directo sin redirección ni desafío en el entorno correspondiente.
2. Verificar la cuenta y el [flujo de aceptación](mercado-pago-setup.md). Con autorización, publicar y verificar la entrega firmada a **https://www.estiloygrena.com/webhooks**. Activar un solo servicio aprobado y revisar el primer movimiento autorizado antes de extender la configuración.
3. Para detener altas de órdenes, desmarcar **Habilitar Mercado Pago** en Configuración. Conservar pago local donde esté permitido. Dejar MERCADO_PAGO_CHECKOUT vacío y volver a desplegar la versión compatible cuando se autorice. Mantener la base, el token, la firma, el modo, el ID del vendedor, los dos receptores, el panel y las tareas de conciliación. Una orden abierta aún puede completarse.
4. Seguir la [recuperación por incidencia](booking-lifecycle.md). Evitar regresar a una versión que desconozca órdenes abiertas. Conservar historial y tablas. Corregir el perfil con el respaldo dirigido si procede. Ante daño, restaurar por separado y conciliar los cambios posteriores a la copia antes de cambiar de base.

## Presupuesto histórico del 16 de diciembre de 2026

Revalidar tarifas y condiciones con los proveedores antes de usar estas estimaciones.

Escenario ilustrativo de $300 MXN por cita, todas pagadas con tarjeta en una exhibición, disponibilidad inmediata, una confirmación combinada y dos recordatorios de utilidad entregados a números mexicanos. Se supone consentimiento en todas las citas, sin descuentos por volumen ni ventanas gratuitas. Se omiten avisos internos, cambios, contracargos y devoluciones. Las cifras no son cotizaciones de las cuentas del negocio.

- [Mercado Pago México](https://www.mercadopago.com.mx/landing/herramientas-para-vender/check-outs) publica 3.49 % más $4 MXN por operación antes de IVA para disponibilidad al instante. En este ejemplo son $14.47 por cobro. Si se cobra en el local se elimina esa comisión. Confirmar tasa, impuestos y plazo en la cuenta.
- [Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing) publica tarifas por mensaje, categoría, mercado, volumen y moneda. El [selector oficial](https://business.whatsapp.com/products/platform-pricing#rates) debe revisarse con la moneda de facturación. Para presupuestar se usó $0.1565 MXN por utilidad, lectura de la tabla mexicana de octubre de 2026 publicada por [ContactShip](https://contactship.ai/en/blog/whatsapp-business-api-pricing-mexico-2026) y [Broadchat](https://broadchat.in/whatsapp-api-pricing/mexico). No se pudo cotejar directamente la celda de la tarifa en el archivo de Meta. Hay una actualización anunciada para enero de 2027. Vuelve a calcular antes de contratar.
- [Vercel](https://vercel.com/pricing) anuncia Pro desde USD 20 al mes con uso incluido sujeto a límites. Hobby es personal, no comercial, y [solo permite cron diario](https://vercel.com/changelog/cron-jobs-now-support-100-per-project-on-every-plan). No se confirmó el plan del salón. Un cron por minuto equivale a 43,200 invocaciones en 30 días, más las diarias. Mide ejecución, tráfico y horas de cómputo, pues las consultas periódicas pueden impedir la suspensión de Neon.
- Se reutilizan [Neon](https://neon.com/pricing) y [R2](https://developers.cloudflare.com/r2/pricing/). Su costo adicional depende de consumo y cuotas contratadas. No se agregó un servicio de colas, intermediario de WhatsApp ni suscripción externa. Si se elige un programador externo, un proveedor de coexistencia o una bandeja de soporte, solicita su cotización por separado.

| Citas | Mercado Pago antes de IVA, MXN | WhatsApp estimado, MXN | Total variable estimado, MXN |
| ---: | ---: | ---: | ---: |
| 50 | 723.50 | 23.48 | 746.98 |
| 100 | 1,447.00 | 46.95 | 1,493.95 |
| 250 | 3,617.50 | 117.38 | 3,734.88 |
| 500 | 7,235.00 | 234.75 | 7,469.75 |

Suma por separado hospedaje, consumos e impuestos. Para adaptar el cálculo multiplica el número real de cobros por el importe cobrado por 0.0349 más $4 por cobro. Aplica la tarifa de Meta al número entregado de mensajes facturables.

## Verificación y evidencia

Ver los [resultados y capturas del 30 de diciembre](release-2026-12-30.md). El proveedor de pruebas local simula HTTP. Sigue pendiente certificar la compra hospedada, la autorización bancaria, los reembolsos, las firmas y el planificador en los ambientes correspondientes. Las pruebas de escritura de medios fueron locales.
