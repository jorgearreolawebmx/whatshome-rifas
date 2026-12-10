# WhatsHome – Sistema de Rifas

Frontend estático en español para GitHub Pages y backend en Google Apps Script con Google Sheets. La interfaz usa la identidad WhatsHome en negro, blanco y rojo, y está preparada para el lema «el negocio del hogar».

## Recursos y costos

La arquitectura usa únicamente servicios con opciones gratuitas: GitHub Pages, Google Apps Script y Google Sheets. Las tipografías Manrope y DM Sans se sirven desde Google Fonts (gratuitas); si no cargan, el sitio usa tipografías del dispositivo. No requiere servidor propio, dominio pagado, librerías con licencia comercial ni API de pago. Las cuentas gratuitas están sujetas a límites de uso establecidos por cada proveedor.

## Contenido

- `index.html`, `styles.css`, `app.js`: sitio público adaptable a móvil, registro de clientes, panel administrativo, cuenta regresiva, tres ruletas de demostración y pantalla del sorteo oficial.
- `Apps-Script/Code.gs`: API, preparación de pestañas, administración, asignación de boletos, enlaces individuales y registro del sorteo.

## Preparar Google Sheets y Apps Script

1. Crea una hoja de cálculo de Google nueva con tu cuenta.
2. Abre **Extensiones → Apps Script** y pega el contenido de `Apps-Script/Code.gs` en `Code.gs`.
3. Guarda y ejecuta `setupWhatsHome` desde el editor. Autoriza el acceso a la hoja. Cuando la hoja esté abierta, también puedes usar el menú **WhatsHome Rifas → Preparar / revisar sistema**.
4. En el cuadro de diálogo crea una clave administrativa de al menos 12 caracteres. Se conserva en las propiedades privadas del proyecto Apps Script. No la pongas en el código del sitio ni en una hoja pública.
5. En Apps Script abre **Implementar → Nueva implementación → Aplicación web**. Ejecuta como tú y permite el acceso a cualquier usuario para que funcione desde GitHub Pages. La API valida las operaciones privadas mediante la clave del panel.
6. Copia la URL que termina en `/exec`.

La preparación crea las pestañas `Config`, `Participants`, `Tickets`, `Draws` y `Operations`. La rifa inicia cerrada. Desde el panel privado, configura edición, precio, cantidad total de boletos y fecha; cambia el estado a **Abierta** para habilitar registros.

## Publicar el frontend gratis en GitHub Pages

1. En GitHub Free, Pages requiere que el repositorio sea público. Sube `index.html`, `styles.css`, `app.js`, `privacidad.html` y `bases.html`; el código será visible. No guardes en el repositorio la clave administrativa ni datos de participantes; la clave se conserva solo en las propiedades privadas de Apps Script.
2. En `app.js`, asigna la URL `/exec` copiada a la constante `API_URL` al principio del archivo, por ejemplo:

   ```js
   const API_URL = "https://script.google.com/macros/s/ID_DE_IMPLEMENTACION/exec";
   ```

3. En GitHub abre **Settings → Pages**, selecciona la rama y carpeta raíz, y guarda.
4. Si modificas `Code.gs` después de publicar, actualiza la implementación existente desde **Implementar → Administrar implementaciones → Editar → Nueva versión**.

### Abrir la vista previa

Descomprime el ZIP y abre `index.html` en el navegador. La vista previa permite registrar participantes de prueba, asignar boletos, abrir sus enlaces personales, administrar la edición desde el panel y realizar un sorteo simulado. Los datos de prueba se guardan en el almacenamiento local del navegador (si el navegador lo permite). Para entrar al panel usa la clave demo `whatsdemo2026`; desde ahí puedes limpiar la demostración con **Reiniciar demo**. También puedes probar las tres ruletas.

El sorteo en la vista previa es una simulación local y no corresponde al mecanismo oficial. No introduzcas datos personales reales. En la versión conectada, el registro y el panel administrativo usan Apps Script y Sheets; basta publicar la URL de Apps Script en `app.js` para cambiar del modo demo al modo conectado.

## Funcionamiento

- Cada registro solicita nombre, correo, teléfono y cantidad (1–10). Apps Script asigna boletos aún libres dentro de un bloqueo de escritura y genera un token aleatorio individual. El enlace personal muestra únicamente el nombre y los boletos de ese participante.
- La cuenta regresiva se ajusta a la hora reportada por Apps Script. La fecha se administra en la zona horaria de Ciudad de México.
- Las tres ruletas pequeñas son demostraciones visuales: no eligen al ganador ni cambian boletos.
- El sorteo oficial elige en el backend entre boletos asignados, usando los dígitos aleatorios de `Utilities.getUuid()` con muestreo por rechazo para evitar sesgo de módulo. Apps Script registra el boleto, participante, hora y evento de sorteo; solo permite un resultado oficial por rifa.
- Los cambios administrativos y el sorteo quedan registrados en `Operations` y `Draws`. El panel conserva la clave en `sessionStorage` hasta cerrar sesión o cerrar la pestaña.
- El precio se muestra como información; esta primera versión no procesa cobros ni confirma pagos. La asignación ocurre al enviar el registro.

## Antes de abrir inscripciones

Configura y publica las bases de participación y el aviso de privacidad de WhatsHome, verifica el premio y las fechas, y confirma el proceso operativo de registro. El formulario incluye una aceptación que debe vincularse a esos documentos cuando estén preparados. No se ha añadido un proveedor de pagos ni costos recurrentes.

## Probar la vista previa

Abre `index.html` en un navegador. Sin URL de Apps Script, el sitio funciona en modo demostración y guarda los registros de prueba en el almacenamiento local de ese navegador. En el panel se muestra la clave de demostración; los datos demo no se envían a Google Sheets y el sorteo demo no elige un ganador oficial. Usa el botón de reinicio del demo para borrar los datos de prueba locales.
