# Manual de usuario de SITE

**Versión:** fase 12E (2026-12-07).
**Dirigido a:** personal de almacén, seguridad, consulta y administración.
**Duración de lectura:** 15–20 minutos. No sustituye la capacitación ni los
procedimientos internos de la organización.

SITE registra cada extintor como un activo individual, muestra su ubicación y
estado actuales y conserva el historial de movimientos, inspecciones y
mantenimiento. La aplicación **no decide** periodos reglamentarios ni sustituye
el criterio del personal competente: las fechas y umbrales se configuran con
información aprobada.

## 1. Antes de empezar

- Abra la dirección HTTPS que le entregue su organización. La cámara del lector
  QR solo funciona en HTTPS (o en `localhost` durante pruebas).
- Use un navegador actualizado (Chrome, Edge, Firefox o Safari).
- No comparta su cuenta ni su contraseña. Cada acción queda auditada con su
  usuario.
- La primera vez, el sistema le pedirá cambiar la contraseña temporal.
- El lector USB 2D funciona como teclado: haga clic en el campo de código y
  escanee; el equipo escribe el código y envía.

## 2. Roles y permisos

Los roles son una **semilla editable** por el administrador; el sistema comprueba
permisos concretos, no el nombre del rol. Con la matriz inicial:

| Acción | `ADMIN` | `ALMACEN` | `SEGURIDAD` | `CONSULTA` |
|---|:---:|:---:|:---:|:---:|
| Ver inventario, movimientos, alertas y reportes | Sí | Sí | Sí | Sí |
| Alta de extintores | Sí | Sí | No | No |
| Editar datos técnicos | Sí | Sí | Sí | No |
| Registrar movimientos operativos | Sí | Sí | Vinculados a mantenimiento | No |
| Enviar/retornar mantenimiento y registrar servicios | Sí | Sí | Sí | No |
| Registrar inspecciones | Sí | No | Sí | No |
| Cambiar condición técnica | Sí | No | Sí | No |
| Dar de baja | Sí | No | Sí | No |
| Adjuntar o anular evidencia en movimientos | Sí | Sí | Sí | No |
| Ajustar una colocación | Sí | No | No | No |
| Configurar umbrales de alerta | Sí | No | No | No |
| Configurar y ejecutar el resumen diario por correo | Sí | No | No | No |
| Exportar reportes | Sí | No | Sí | No |
| Administrar usuarios, roles, ubicaciones y catálogos | Sí | No | No | No |
| Ver auditoría | Sí | No | No | Sí |
| Registrar dispositivos offline | Sí | No | No | No |

Si una opción no aparece en el menú o recibe «No tienes permiso para realizar
esta acción», solicite el permiso al administrador. No intente evitar el control
desde otro equipo: el servidor también lo verifica.

## 3. Inicio y cierre de sesión

1. Abra la dirección del sistema.
2. Ingrese su correo y contraseña.
3. Si es su primer acceso, cambie la contraseña temporal. Use entre 12 y 128
   caracteres; no se permiten contraseñas comunes.
4. Al terminar, use **Cerrar sesión** en el menú. Si hay borradores sin
   sincronizar, el sistema le advertirá antes de borrar la copia local.

La sesión se renueva automáticamente mientras trabaja. Si expira, vuelva a
iniciar sesión; no pierde los datos ya confirmados en el servidor.

## 4. Navegación

El menú lateral muestra solo lo que sus permisos permiten:

- **Inicio:** dashboard operativo.
- **Inventario:** listado y ficha de cada extintor.
- **Movimientos:** historial global, lotes documentales y movimiento a varios
  extintores.
- **Escanear:** cámara QR y entrada manual/USB.
- **Mantenimiento:** órdenes, servicios y retornos.
- **Inspecciones:** registro y consulta.
- **Alertas:** vencimientos calculados y, para `ADMIN`, umbrales.
- **Sincronización:** operación sin conexión.
- **Reportes:** inventario, movimientos, mantenimiento, inspecciones y bajas.
- **Administración:** usuarios, roles, ubicaciones, catálogos, auditoría y notificaciones por correo.

Los botones de acción respetan los permisos: si no ve **Dar de baja**, **Ajustar**
o **Cambiar condición**, su rol no los permite.

## 5. Inventario

### 5.1 Buscar y filtrar

1. Abra **Inventario**.
2. Escriba en **Buscar** un código, serial, marca o modelo.
3. Combine los filtros de **Tipo**, **Ubicación**, **Estado logístico**,
   **Condición técnica** y **Orden**.
4. Pulse **Aplicar filtros**. **Limpiar filtros** restaura la vista.
5. Active **Incluir dados de baja** solo cuando necesite consultarlos.

La lista se pagina en el servidor y muestra «Mostrando N de TOTAL extintores».
Los filtros no cambian datos.

### 5.2 Interpretar el listado

| Estado logístico | Significado |
|---|---|
| En almacén | Disponible en un almacén. |
| Asignado | Colocado en un área o sede para uso. |
| En mantenimiento | En taller o proveedor, dentro de una orden. |
| Dado de baja | Fuera de servicio; se conserva en el historial. |

| Condición técnica | Significado |
|---|---|
| Operativo | Apto para uso según la última revisión registrada. |
| Observado | Requiere seguimiento; no implica baja automática. |
| No operativo | No debe usarse; mantiene su ubicación y trazabilidad. |
| Pendiente de inspección | Aún sin inspección registrada o con estado por definir. |

La **ubicación actual** es la del último movimiento confirmado. No se edita
directamente: cambia al registrar un movimiento.

### 5.3 Ficha del extintor

Haga clic en un código para abrir la ficha. Allí encontrará:

- Identificación: código de activo (inmutable), tipo, marca, modelo, serial.
- Ubicación, estado logístico y condición técnica actuales.
- Fechas de vencimiento separadas por categoría (equipo, inspección,
  mantenimiento, recarga, prueba hidrostática).
- Acciones permitidas: editar datos técnicos, cambiar condición, etiqueta, QR,
  movimientos, mantenimiento, inspección, baja o ajuste.
- Historial y auditoría del activo.

**El código de activo no se puede cambiar.** El QR solo contiene ese código y no
concede acceso: para abrir la ficha hay que iniciar sesión.

## 6. Alta de un extintor

Requiere `extinguishers.create` (`ADMIN` o `ALMACEN`).

1. En **Inventario**, pulse **Nuevo extintor**.
2. Complete los datos del equipo y elige el **tipo**.
3. Indique la **ubicación inicial**: debe ser un almacén o área activa. Una sede,
   un taller o una ubicación inactiva se rechazan.
4. Registre la **condición inicial**. Un extintor en un área no puede quedar como
   `NO_OPERATIVO`; en ese caso, use un almacén o corrija la condición.
5. Guarde. El servidor genera el código (`EXT-000001`, …) y el movimiento de
   ingreso.
6. Imprima la etiqueta desde la ficha o desde **Escanear**.

Si el guardado falla por falta de red, no se crea nada. Revise los campos
indicados; el formulario no inventa códigos ni ubicaciones.

### 6.1 Carga inicial desde archivo

Requiere `extinguishers.create` (`ADMIN` o `ALMACEN`). Se usa para incorporar un
inventario existente en CSV o JSON sin registrar los extintores uno por uno.

1. En **Inventario**, pulse **Importar carga inicial**.
2. Pulse **Descargar plantilla CSV** y complete una fila por extintor. Las
   columnas y los formatos aceptados son los de la plantilla; una cabecera
   desconocida rechaza el archivo.
3. Elija el **formato** (`CSV` o `JSON`) y adjunte el archivo (máximo 5 MB).
4. Complete **Recibido por**, **Referencia documental** y **Motivo**. Estos datos
   se copian al movimiento de ingreso y quedan en la auditoría.
5. Pulse **Previsualizar**. El servidor valida el archivo y devuelve un reporte
   por fila, con totales por sede y ubicación, errores y advertencias. En esta
   etapa **no se escribe nada**.
6. Revise las filas inválidas y, si corresponde, corrija el archivo y vuelva a
   previsualizar. Las advertencias por serial duplicado no bloquean la carga.
7. Pulse **Confirmar carga**. Cada fila válida se registra con su código de
   activo y su movimiento de ingreso (`CARGA_INICIAL`); las inválidas se omiten
   y se informan en el resultado.

Cambiar el archivo o cualquier dato del formulario invalida la previsualización:
debe previsualizar de nuevo antes de confirmar. La confirmación usa el mismo
archivo y el comprobante del servidor; repetirla no duplica extintores.

## 7. Escanear y etiquetas

### 7.1 Cámara

1. Abra **Escanear** y permita el uso de la cámara.
2. Apunte al QR de la etiqueta.
3. El sistema resuelve el código y abre la ficha o la acción disponible.

Si la cámara está denegada o no existe, use la entrada manual: el código sigue
siendo suficiente. La cámara no funciona sin HTTPS ni sin permiso del navegador.

### 7.2 Lector USB

1. Haga clic en el campo de código.
2. Escanee con el lector. El equipo envía el código como si se escribiera.
3. Confirme la búsqueda. Si el lector añade un salto de línea, la búsqueda se
   ejecuta automáticamente.

### 7.3 Etiqueta

Desde la ficha, abra **Etiqueta**. Incluye el código textual y el QR; no incluye
datos personales, ubicación ni fechas. Imprima en un tamaño legible y fije la
etiqueta al equipo. Si se deteriora, reimprima desde la ficha: el código no
cambia.

## 8. Movimientos

Requieren `movements.create` (`ADMIN` y `ALMACEN`). `SEGURIDAD` registra los
vinculados a mantenimiento. El movimiento y la actualización de ubicación/estado
se guardan **en una sola transacción**.

### 8.1 Reglas que debe respetar

- El **origen** debe coincidir exactamente con la ubicación y colocación actual.
  Si el sistema muestra otro origen, no insista: actualice la ficha o revise el
  último movimiento.
- El **destino** debe ser válido para el tipo de movimiento y distinto del
  origen.
- La **fecha y hora** no puede ser futura (tolerancia de 5 minutos) ni anterior
  al alta o al movimiento previo.
- Un doble clic no duplica el movimiento: el sistema usa una clave de
  idempotencia y responde con el mismo resultado.
- No se borran movimientos. Si hubo un error, se corrige con un **ajuste**
  justificado (solo `ADMIN`).

### 8.2 Salida

1. Abra la ficha y elija **Salida**.
2. Seleccione el destino (área o sede según corresponda).
3. Complete fecha, solicitado/entregado/recibido, autorizado y referencia
   documental si su procedimiento lo exige.
4. Confirme. La ubicación pasa al destino y el estado logístico se actualiza.

### 8.3 Traslado

Igual que la salida, pero se usa para mover el activo entre ubicaciones sin
cambiar su situación operativa. El origen debe ser el actual.

### 8.4 Retorno a almacén

Seleccione el almacén de destino. El activo vuelve a estar disponible en
almacén. No use este movimiento para retornar de mantenimiento: existe un flujo
específico.

### 8.5 Baja

Requiere `extinguishers.retire` (`ADMIN` o `SEGURIDAD`).

1. Abra la ficha y elija **Dar de baja**.
2. Indique autorizado por, motivo y referencia documental.
3. Confirme. El activo queda **Dado de baja** y conserva todo su historial.

No se permite dar de baja un extintor con una orden de mantenimiento abierta o
en proveedor. Ciérrela o retórnela primero.

### 8.6 Ajuste

Requiere `movements.adjust` (solo `ADMIN`). Corrige una colocación errónea ya
registrada, con motivo y referencia. Si reactiva un activo dado de baja, debe
indicar el movimiento que corrige. El ajuste no cambia la condición técnica.

### 8.7 Adjuntos del movimiento

Desde la fase 4, cualquier movimiento —incluida la **baja**— admite evidencia
binaria opcional. Abra el detalle del movimiento (historial del activo o
**Movimientos**) para ver el panel **Adjuntos**.

- Escribir (subir o anular) requiere `movements.create`; leer y descargar requiere
  `movements.read`. `CONSULTA` solo ve y descarga; no puede subir ni anular.
- Se admiten PDF, JPG y PNG de hasta 5 MB, con un máximo de cinco adjuntos activos
  por movimiento. La descarga exige sesión y no hay URL pública.
- **Anular** pide un motivo y conserva el archivo y el registro; no hay borrado
  físico. Un ajuste o una corrección no copia los adjuntos del movimiento
  original.
- El adjunto es opcional: la referencia documental (`documentRef`) sigue siendo
  obligatoria donde ya lo es (ingreso, mantenimiento externo, baja y ajuste).

### 8.8 Capturar una foto con la cámara

Desde la fase 6, el panel **Adjuntos** permite fotografiar la evidencia con la
cámara del dispositivo, sin salir de la aplicación.

1. Abra el panel **Adjuntos** del servicio, la inspección o el movimiento.
2. Pulse **Tomar foto** y permita el acceso a la cámara cuando el navegador lo
   pida. La acción solo aparece en navegadores compatibles y en conexión segura
   (HTTPS o `localhost`).
3. Encuadre el documento y pulse **Capturar foto**. La imagen se reduce y se
   convierte a JPG; verá una vista previa antes de enviarla.
4. Si la foto no sirve, pulse **Repetir foto**. Para descartarla, **Quitar**.
5. Pulse **Subir adjunto**. La foto pasa a la lista con su autor, fecha y tamaño.

La foto es un adjunto normal: cuenta para el máximo de cinco activos, se descarga
con sesión y se anula con motivo. La aplicación no guarda la foto en el teléfono,
no conserva la cámara encendida y descarta los metadatos de geolocalización al
reducir la imagen. Si la cámara no está disponible, use **Agregar adjunto** para
escoger un archivo PDF, JPG o PNG.

### 8.9 Movimiento a varios extintores y lotes

Desde la fase 7, una operación con varios activos se registra como **un lote**
con un documento único. El lote no sustituye al movimiento individual: cada
extintor conserva su origen validado, su secuencia, su auditoría y sus adjuntos.

1. En **Inventario**, seleccione dos o más extintores y pulse **Registrar
   movimiento**. También puede abrir **Movimientos** y usar **Ver lotes**.
2. Elija el tipo (`SALIDA`, `TRASLADO` o `RETORNO_ALMACEN`), el destino, la fecha
   y los responsables. La **referencia documental** es obligatoria: identifica el
   lote y se copia como documento de cada movimiento.
3. Confirme el lote. Verá el código `LOTE-000001` y el resultado por extintor.
   Los activos válidos se confirman; los rechazados muestran su motivo y puede
   reintentar solo esos.
4. Abra el enlace del lote para ver la cabecera y todos los movimientos
   enlazados, o abra cada movimiento desde la tabla.

Reglas del lote:

- El destino y la fecha son comunes; el **origen** se valida contra la ubicación
  vigente de cada activo. Un activo con origen distinto, versión desactualizada o
  estado no movible se rechaza sin revertir los demás.
- Si **ningún** activo se confirma, no se crea la cabecera: no quedan documentos
  sin respaldo.
- La cabecera es inmutable: no se edita, no se anula y no admite adjuntos
  propios. La evidencia binaria se adjunta en cada movimiento y una corrección se
  registra con un **ajuste** justificado.
- El lote se captura solo en línea. La operación sin conexión sigue generando un
  borrador por activo, sin cabecera.
- Se admiten entre 1 y 100 activos por lote, sin repetir el mismo extintor.

## 9. Mantenimiento

Requiere `maintenance.manage` (`ADMIN`, `ALMACEN`, `SEGURIDAD` para consultar y
operar según la matriz).

1. **Enviar a mantenimiento:** desde la ficha, elija el proveedor o taller de
   destino, la fecha y los datos de autorización. El activo pasa a
   **En mantenimiento** y se abre una orden.
2. **Registrar servicio:** dentro de la orden, añada cada servicio realizado con
   su tipo, fecha, proveedor y referencia documental. Sin al menos un servicio no
   se puede cerrar la orden.
3. **Retorno:** registre la fecha, el destino (almacén o área activa) y la
   referencia documental si el proveedor es externo. La orden se cierra y el
   activo vuelve a la ubicación indicada.
4. **Corregir un servicio:** abra la orden, use **Corregir** en el servicio
   equivocado y complete los datos correctos con el motivo. Se crea un servicio
   nuevo enlazado; el original permanece visible y la orden, el proveedor y el
   ejecutor no cambian. No se puede corregir dos veces el mismo servicio.
5. **Adjuntar evidencia:** en la orden, use **Adjuntos** en el servicio para
   abrir su panel. Se admiten PDF, JPG y PNG de hasta 5 MB, con un máximo de cinco
   adjuntos activos por servicio. También puede usar **Tomar foto** si el
   dispositivo tiene cámara (ver 8.8). La descarga exige sesión. **Anular** pide
   un motivo y conserva el archivo y el registro para auditoría; no hay borrado
   físico.

Las fechas de mantenimiento y recarga son independientes de la fecha del equipo y
de la inspección. No las mezcle en un solo campo.

## 10. Inspecciones

Requiere `inspections.create` (`ADMIN` o `SEGURIDAD`).

1. Abra la ficha y elija **Registrar inspección**.
2. Complete la fecha, el resultado, el inspector y las observaciones.
3. Guarde. La inspección queda en el historial y alimenta las alertas según la
   fecha objetivo configurada.
4. **Corregir una inspección:** abra el detalle, elija **Corregir inspección** y
   complete los datos correctos con el motivo. Se crea una inspección nueva
   enlazada; la original se conserva y no puede corregirse dos veces.
5. **Adjuntos:** el detalle incluye el panel **Adjuntos**. Los límites y reglas
   son los mismos que en mantenimiento; la corrección de una inspección no copia
   los adjuntos del registro original. También puede capturar la evidencia con
   **Tomar foto** (ver 8.8).

Una inspección no cambia automáticamente la condición técnica: si corresponde un
cambio, regístrelo por separado con su motivo. El sistema no deduce resultados ni
periodos.

## 11. Alertas

**Alertas** calcula, para cada activo y categoría, si la fecha objetivo está
vencida, por vencer o vigente, según los umbrales configurados.

- Filtre por categoría, estado, ubicación, código y orden.
- **Retorno de mantenimiento pendiente** usa la fecha prevista de la orden
  abierta; una orden sin esa fecha o ya cerrada no genera alerta.
- **Sin fecha configurada** significa que falta el dato; no es un vencimiento.
- **Sin umbral** significa que el administrador no definió días de anticipación.
- Abra la ficha desde la alerta para revisar o corregir el dato de origen.

Los umbrales (**Configurar umbrales**, solo `ADMIN`) se definen por categoría con
días de anticipación. No invente periodos: use la política aprobada, el
certificado o la indicación del responsable. Las alertas se calculan al consultar.

Si un administrador activa el **resumen diario por correo** (fase 5), los usuarios
activos con permiso de alertas reciben como máximo un correo al día con los
activos vencidos y por vencer. El resumen complementa las alertas de la pantalla:
si está desactivado o el correo falla, las alertas siguen disponibles. No hay
correo inmediato por movimiento ni WhatsApp/SMS.

## 12. Dashboard y reportes

- **Inicio** resume el inventario, los estados, las alertas y la actividad
  reciente. Los enlaces llevan al listado filtrado.
- **Reportes** ofrece inventario, movimientos, mantenimiento, inspecciones y
  bajas/ajustes. Aplique filtros y exporte a CSV, PDF o Excel cuando tenga
  `reports.export`.
- La exportación respeta los filtros aplicados y no incluye datos de otros
  usuarios ni secretos. El CSV se genera en UTF-8 con BOM (Excel reconoce
  acentos) y protege las celdas que empiezan por `=`, `+`, `-` o `@` prefijándolas
  con `'` para evitar fórmulas. El PDF se genera en A4 horizontal con título,
  filtros, fecha y numeración, y admite hasta 5 000 filas. El Excel incluye una
  hoja con título, filtros, cabecera fija, autofiltro y fechas y números tipados;
  CSV y Excel admiten hasta 100 000 filas. Para volúmenes mayores, acote los
  filtros. Aun así, revise el archivo antes de compartirlo.

## 13. Operación sin conexión (PWA)

Disponible solo si un administrador registró su dispositivo (`devices.manage`) y
se lo asignó.

1. Con conexión, abra **Sincronización** y descargue el alcance. La copia local
   queda cifrada en el navegador y vale **7 días** desde la última sincronización.
2. Sin conexión puede consultar fichas resumidas, ubicaciones y catálogos del
   alcance, y **guardar borradores** de movimientos operativos, inspecciones,
   envío y retorno de mantenimiento.
3. Los borradores **no cambian** la ubicación, el estado ni el historial hasta
   que se confirman. La fuente de verdad es el servidor.
4. Al recuperar conexión, abra **Sincronización** y envíe los pendientes. Cada
   borrador se confirma una sola vez; un duplicado se detecta por su identificador.
5. Si un borrador queda en **Conflicto**, lea el código y el mensaje, corrija el
   dato y reintente. Si el hecho ya ocurrió, regístrelo como un movimiento nuevo;
   no edite la base.

**Solo en línea:** bajas, ajustes, cambio de condición y toda la administración.
La interfaz no ofrece guardarlos como borrador y el servidor los rechaza.

Al cerrar sesión se borran la copia local, los borradores y la clave del usuario.
Si hay pendientes, el sistema advierte antes. Al vencer los 7 días, la copia deja
de mostrarse hasta una nueva sincronización.

## 14. Administración

Solo para `ADMIN` (y auditoría para `CONSULTA` según la matriz).

- **Usuarios:** crear con rol mínimo, contraseña temporal y cambio obligatorio;
  editar nombre, estado y roles; resetear contraseña. No se borran usuarios: se
  desactivan para conservar la auditoría.
- **Roles y permisos:** los cuatro roles iniciales son una semilla. Cambie
  permisos con cuidado; el backend los aplica de inmediato.
- **Ubicaciones:** cree sedes, almacenes, áreas y talleres según la jerarquía
  aprobada. No desactive una ubicación con extintores, hijos activos u órdenes
  abiertas.
- **Catálogos:** tipos de extintor y contrapartes externas. Una contraparte
  inactiva no se ofrece en nuevas órdenes.
- **Auditoría:** consulte las acciones sensibles con usuario, fecha y detalle. No
  se puede editar ni borrar desde la aplicación.
- **Notificaciones por correo:** active o desactive el resumen diario, defina la
  hora local y las categorías incluidas. **Guardar configuración** aplica los
  cambios; **Enviar correo de prueba** llega solo a su dirección; **Ejecutar
  ahora** exige que el resumen esté activo y no duplica el envío del día. La cola
  de salida muestra día, destinatario, alertas, estado, intentos y último error, y
  se filtra por estado y día.

## 15. Mensajes frecuentes y qué hacer

| Mensaje / código | Qué significa | Qué hacer |
|---|---|---|
| «Tu sesión expiró» | El access token venció y el refresh no fue válido. | Inicie sesión de nuevo. |
| «No tienes permiso para realizar esta acción» | Falta el permiso en el servidor. | Solicite el permiso; no use otra cuenta. |
| `ORIGIN_MISMATCH` | El origen enviado no es la ubicación/colocación actual. | Actualice la ficha y registre desde el origen correcto. |
| `INVALID_TRANSITION` | La combinación de estados/origen/destino no es válida. | Revise el estado actual y el tipo de movimiento. |
| `DESTINATION_INVALID` | Destino inactivo, del tipo incorrecto o igual al origen. | Elija un destino activo y distinto. |
| `DATE_IN_FUTURE` / `DATE_BEFORE_EVENT` | Fecha futura o anterior al último hecho. | Corrija la fecha según el movimiento real. |
| `CONCURRENCY_CONFLICT` | Otro usuario actualizó el registro. | Recargue y repita con los datos actuales. |
| `MAINTENANCE_ORDER_ACTIVE` | Hay una orden abierta o en proveedor. | Cierre o retorne la orden antes de la baja. |
| `CORRECTION_ALREADY_EXISTS` | El registro ya tiene una corrección o es una corrección. | Abra la corrección vigente; no corrija dos veces el mismo hecho. |
| `MAINTENANCE_SERVICE_NOT_FOUND` | El servicio no existe en la orden. | Recargue la orden y verifique el servicio. |
| `CONDITION_NOT_ASSIGNABLE` | Un activo en área no puede quedar no operativo. | Use un almacén o revise la condición. |
| `IDEMPOTENCY_CONFLICT` | Se reutilizó una clave con otros datos. | Recargue y registre de nuevo; no reenvíe el formulario viejo. |
| `ATTACHMENT_TYPE_INVALID` / `ATTACHMENT_TOO_LARGE` | El archivo no es PDF/JPG/PNG o supera 5 MB. | Convierta o reduzca el archivo antes de subirlo. |
| `ATTACHMENT_LIMIT_REACHED` / `ATTACHMENT_DUPLICATE` | Ya hay cinco adjuntos activos o el mismo archivo está subido. | Anule un adjunto si procede o revise el existente. |
| `ATTACHMENT_ALREADY_VOIDED` | El adjunto ya fue anulado. | Recargue el panel; no repita la anulación. |
| `MOVEMENT_NOT_FOUND` | El movimiento no existe o fue reemplazado por un ajuste. | Recargue el historial del activo y abra el movimiento vigente. |
| `EMAIL_DIGEST_DISABLED` | Se intentó ejecutar el resumen sin activarlo. | Active y guarde la configuración antes de ejecutar. |
| `EMAIL_DELIVERY_FAILED` | El servidor SMTP rechazó o no aceptó el correo de prueba. | Revise host, puerto, TLS y credenciales con operación. |
| «Error de red» | No se pudo contactar al servidor. | Verifique la conexión; si estaba guardando, confirme si el borrador quedó local. |
| «Sin umbral» / «Sin fecha» | Falta configuración o dato de origen. | Complete la fecha o pida al administrador el umbral aprobado. |

Nunca comparta capturas con datos personales ni contraseñas. Si un error se
repite, anote la hora, el código y el `requestId` que muestra la interfaz y
comuníquelo al soporte.

## 16. Buenas prácticas

- Registre el hecho cuando ocurre; no reconstruya semanas después sin evidencia.
- Use la referencia documental para bajas, ajustes y mantenimiento externo.
- Verifique el origen antes de confirmar; el sistema no permite “forzar” un
  traslado desde otra ubicación.
- No cambie la condición técnica para “desbloquear” una operación; use el flujo
  correcto.
- Imprima etiquetas legibles y reemplácelas si el QR se daña.
- Cierre sesión en equipos compartidos y no guarde contraseñas en el navegador.
- Si detecta un dato equivocado, corríjalo con el movimiento o ajuste
  correspondiente; el historial no se borra.
