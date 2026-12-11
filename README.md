# WhatsHome · Plataforma de puntos, promociones y sorteos

Sitio estático (GitHub Pages) + backend en Google Apps Script con Google Sheets y Google Drive. Sin servicios de pago.

- `index.html`: portada (sin datos de clientes).
- `admin/`: panel de administración (protegido con contraseña validada en el servidor).
- `cliente/#alias-token`: portal personal de cada cliente (enlace privado, no indexado).
- `apps-script/`: código del backend (se publica con `clasp push`).
- `js/config.js`: solo la URL pública del backend. **Nunca** poner claves aquí: el repositorio es público.
- `dev/`: simulador local y pruebas (`node dev/servidor-local.mjs --limpio` y `node dev/pruebas.mjs`).

## Primer acceso

No existe contraseña predeterminada. Al abrir `admin/` por primera vez, el sistema escribe un **código de instalación** en la pestaña privada `Instalacion` de la hoja "WhatsHome Rifas - Base de datos". Con ese código la dueña crea su contraseña (mínimo 10 caracteres).

## Actualizar el backend

```
cd apps-script
clasp push --force
clasp create-version "descripción"
clasp create-deployment -i <ID de implementación> -V <versión>
```

Usar siempre la misma implementación para que la URL de `js/config.js` no cambie.
