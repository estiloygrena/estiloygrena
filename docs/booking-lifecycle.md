# Operación de citas y pagos

La fecha se interpreta en America/Monterrey. Las columnas timestamptz y las sesiones PostgreSQL usan UTC. Los precios son enteros en centavos de MXN. Los enlaces de calendario solo incluyen el servicio, folio, hora y ubicación. El ICS conserva UID y secuencia, con fechas UTC compatibles con Apple Calendar. Los enlaces descargados no son suscripciones. Al reprogramar, vuelve a agregar el evento.

## Reserva

1. La disponibilidad pública se calcula con los turnos del negocio y del barbero, cierres, excepciones, anticipación, duración, intervalos, preparación y limpieza.
2. POST /api/reservas comprueba origen, límite de solicitudes, aceptación y datos. La transacción serializada vuelve a consultar el servicio, política, precio y horario. El índice único de solicitud permite repetir el mismo envío. Otra petición para el mismo cliente, servicio y hora se rechaza. PostgreSQL protege el intervalo incluso si otro escritor omite la consulta de disponibilidad.
3. **Pagar en el local** confirma la cita con $0 cobrados y el precio completo como saldo. **Pagar anticipo** aparta el horario por el importe fijo o porcentaje configurado. **Pagar el total** aparta por el precio completo. Si el anticipo equivale al total, solo se ofrece el total en línea. Se respeta la política local de cada servicio.
4. Antes de crear la cita se comparan precio y pago de hoy con la oferta que aceptó el cliente. Si cambian, se solicita otra revisión. En cada apartado se guardan la moneda MXN, el servicio, el precio en centavos, la regla, el importe, el horario, la duración, el barbero y el vencimiento. El límite es el menor entre el inicio de la cita y la vigencia configurada, actualmente 15 minutos. El servidor vuelve a validarlo al confirmar.
5. El cliente guarda el enlace privado y continúa a [Checkout Pro vía Orders](mercado-pago-setup.md). Cada generación tiene una referencia UUID guardada antes del envío a Mercado Pago. Las pestañas adicionales pueden retomar la misma orden abierta. Solo un rechazo definitivo permite otra generación, con un límite de cinco. La autorización bancaria ocurre en Mercado Pago. El retorno firmado muestra el resumen incluso en otro navegador. El enlace de administración del cliente conserva sus propios permisos.
6. Las notificaciones firmadas, la consulta del cliente y el programador recuperan el estado del proveedor. Se cotejan cuenta, entorno, referencia, modalidad, moneda e importes de la orden y del pago. Se requieren fondos acreditados. Una consulta de retorno manipulada nunca autoriza una cita. Las órdenes integradas y Preferencias históricas tienen rutas de conciliación separadas.
7. En una transacción, el servidor registra el movimiento y recalcula el saldo. Si el apartado sigue vigente y la agenda lo permite, confirma una vez y programa los avisos autorizados. Las llamadas a Mercado Pago y WhatsApp ocurren fuera del bloqueo.

## Caja y cambios en el panel

- En **Citas → folio**, revisar por separado estado de cita, cobros, devoluciones, disputas, contracargos y saldo. Comprobar los intentos antes de solicitar otro pago. Registrar solo lo recibido en el local. El identificador de la operación y el saldo esperado impiden aplicar un envío repetido o desactualizado.
- Ejemplo exclusivo de pruebas con $350 y 30 %. Tras la acreditación de $105, registrar una vez los $245 restantes. El saldo queda en $0. Una cita pagada por completo ya tiene saldo cero. En pago local se reciben los $350 en la barbería.
- Reprogramar conserva movimientos y revalida el intervalo. Para sustituir un servicio en una cita confirmada, revisar con el cliente el nuevo precio y la duración. El cambio se guarda con los datos anteriores y los nuevos. Se aplican los abonos existentes. Si hay excedente hay que conciliarlo. No se genera otro cargo en línea.
- Cancelar conserva el historial. Para devolver dinero, comprobar el saldo reembolsable, la política aprobada y la cuenta, autorizar de forma explícita en el folio y verificar el resultado antes de reintentar. Las devoluciones pendientes requieren seguimiento. En una disputa abierta, confirmar primero la resolución con Mercado Pago, documentarla y usar la confirmación de revisión en el panel.

## Recuperación

| Situación | Comportamiento y acción |
| --- | --- |
| Cierre de pestaña o internet interrumpido | Reabrir el enlace privado. Si se perdió, verificar identidad fuera del sitio y usar Citas → folio → Reemplazar el enlace privado. La liga anterior deja de funcionar. |
| Orden enviada sin respuesta o sin ID guardado | No repetir el cobro. El programador busca por referencia y fechas. Después de dos minutos sin resultado se marca para revisión. Si la cuenta no permite buscar, consultar el panel y usar Pagos → Consultar un pago por ID con la orden ORD. |
| Pago pendiente o reto | La agenda libera el horario vencido aunque el banco siga procesando. Las consultas quedan activas. Revisar Pagos y evitar volver a cobrar hasta aclararlo. |
| Rechazo o cancelación del proveedor | Se registra el intento fallido. El cliente puede volver a intentar durante el apartado. El rechazo inmediato se muestra en pantalla. Los casos sin resolver generan aviso si hay permiso. |
| Aprobación tardía o bloqueo posterior | EXPIRED o CANCELLED conserva el movimiento y requiere revisión. Mantener la otra cita. Ofrecer devolución verificada o acordar otro horario y crear una cita manual tras conciliar. No registrar el cargo como efectivo. No se traspasan saldos automáticamente. |
| Monto, moneda, comercio o referencia incorrectos | Sin confirmación. Revisar el ID en Pagos y la cuenta del proveedor. Consultar de nuevo después de corregir la configuración. Nunca forzar el estado pagado. |
| Cancelación pagada | Revisar la política publicada. El cambio de estado no devuelve dinero. La devolución necesita autorización explícita y queda auditada. |
| Webhook repetido, perdido o tardío | Clave por recurso y solicitud, nueva lectura del proveedor, protección por fecha, acumulado reembolsado y transacción única. La cola reintenta errores hasta diez veces antes de pedir revisión. Las capturas se vuelven a revisar periódicamente durante 90 días. Conservar webhooks para eventos posteriores. |
| Reembolso o disputa | Conservar la cita y consultar la cuenta. Un contracargo modifica el saldo cuando lo confirma la orden. Casos sin vínculo verificable quedan en revisión. Marcar como revisada solo tras resolver la diferencia. |

## Avisos y acceso

Cada cambio de horario invalida los avisos pendientes de la revisión anterior, incrementa la secuencia y agenda solamente recordatorios futuros. Una cancelación invalida los recordatorios y crea un aviso único por destinatario. La baja desde el enlace afecta esa cita. BAJA, STOP o SALIR revocan los permisos vigentes del teléfono reconocido. Si cambia el teléfono desde administración se retira el permiso anterior.

Los enlaces privados son credenciales. La base guarda su hash y, para nuevas citas, un valor aleatorio que permite reconstruir el enlace con AUTH_SECRET. No compartirlo en reportes, analítica ni calendarios. Configurar redacción de rutas /reservacion/* y de parámetros de verificación en registros de infraestructura. Rotar AUTH_SECRET requiere renovar enlaces para avisos y volver a iniciar sesión en administración.
