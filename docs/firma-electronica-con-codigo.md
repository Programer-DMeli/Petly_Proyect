# Firma electrónica con código privado de Petly

Petly registra una aceptación electrónica vinculada a una versión concreta del contrato. Cada firmante inicia la acción desde su propia cuenta y rol, recibe un código aleatorio de seis dígitos en sus notificaciones privadas, y confirma su consentimiento dentro de cinco minutos. El código es de un solo uso; los reenvíos invalidan el anterior y la aplicación limita intentos y reenvíos. El código no se envía por correo ni por notificaciones push.

La aplicación guarda un hash HMAC para validar el código y cifra temporalmente el valor que se muestra a la cuenta destinataria. Al usarlo, invalidarlo o purgarlo por vencimiento, borra el valor cifrado. Los consentimientos quedan asociados al usuario, rol, fecha y hash de la versión. El PDF final se genera cuando las dos partes aceptaron esa misma versión. La entrega requiere ambos consentimientos y el documento final persistido.

Este mecanismo es una **firma electrónica con código**. No se presenta como firma digital certificada. Antes de usarlo como mecanismo contractual en producción, debe revisarse con asesoría legal local: requisitos de consentimiento informado, validez probatoria, identidad y atribución, conservación y acceso al expediente, texto de términos, privacidad de datos personales, jurisdicción, y reglas para rectificación o impugnación. La configuración de términos debe incluir una versión y aprobación institucional registradas.

Para eliminar el ciphertext vencido de manera periódica, prográmese el comando `python manage.py purgar_codigos_firma_expirados` mediante el planificador operativo. La API también redacta los códigos vencidos al consultar la bandeja de notificaciones.
