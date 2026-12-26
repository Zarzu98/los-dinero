# Activar la conexión automática en una cuenta invitada

Abre [Los Dinero](https://zarzu98.github.io/los-dinero/) con la cuenta de Google que recibió la invitación. Marca **Mantener la sesión iniciada** en tu dispositivo personal. Abre la invitación y comprueba que puedes ver el espacio. El permiso de solo lectura se mantiene aunque actives la conexión automática.

Pulsa la **nube → Conexión automática**. Si aparece **Comprobar compartidos**, púlsalo. Si detecta el espacio, ya tienes configurada la conexión. Si tenías una implementación anterior, [actualízala](README.md#actualizar-una-conexión-existente).

## Antes de vincular el primer dispositivo

- La app comprueba la cuenta mediante una versión guardada en el área privada de Drive. Si nunca has tenido un espacio privado y tu cuenta está vacía, usa **Empezar sin datos → Crear espacio** y espera a que se guarde. Puede estar vacío. Si esperabas encontrar datos, revisa la cuenta antes de continuar.
- Necesitas un proyecto personal de Apps Script asociado al **mismo proyecto de Google Cloud que usa Los Dinero**. Crear un script con su proyecto predeterminado no basta. Pide a quien administra Los Dinero que compruebe si puedes asociarlo. Si Google no te permite usar ese proyecto, detente aquí. Puedes seguir utilizando la autorización directa de Drive.
- No uses la implementación de la persona que te invitó. No compartas contraseñas, claves, códigos de vinculación ni la URL de tu implementación.

## Si partes de cero y no utilizas Atajos

1. Crea un proyecto en [Apps Script](https://script.google.com/home) con la cuenta invitada. En **Configuración del proyecto**, asócialo al proyecto de Google Cloud indicado arriba y activa la visualización de `appsscript.json`.
2. En un proyecto nuevo, pega esto en `Código.gs`. Si ya tienes un atajo con `doPost`, conserva su código y sigue las instrucciones de la app para añadir solo la línea de conexión.

```js
function doPost(e) {
  if (e.parameter.ldsync === '1') return ldSync_(e)
  return ContentService.createTextOutput('Solicitud no válida')
}
```

3. Crea el archivo de secuencia `Conexion.gs` y pega el [código de conexión](Conexion.gs).
4. Solo para un proyecto nuevo y sin otros servicios, usa este contenido en `appsscript.json`.

```json
{
  "timeZone": "Europe/Madrid",
  "dependencies": {},
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "oauthScopes": [
    "https://www.googleapis.com/auth/drive.appdata",
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/script.external_request"
  ]
}
```

5. Guarda y ejecuta `comprobarCompartidos`. Autoriza los permisos con la cuenta invitada. Comprueba en el registro que aparece el número de espacios esperado.
6. Selecciona **Implementar → Nueva implementación → Aplicación web**. Elige ejecutar como tú y acceso **Cualquier usuario**. Esto permite que la app llame a la URL sin iniciar sesión en el navegador. El script valida una clave de dispositivo antes de atender las operaciones de Drive. Mantén privado el proyecto y conserva la URL que termina en `/exec`.

## Vincular cada dispositivo

1. En tu proyecto ejecuta `vincularDispositivo`. En **Configuración del proyecto → Propiedades del script**, copia el valor de `LD_VINCULAR`. Es de un solo uso y caduca a los 15 minutos.
2. En Los Dinero pulsa **nube → Conexión automática**, pega tu URL y tu código y pulsa **Vincular dispositivo**.
3. Vuelve a **Conexión automática → Comprobar compartidos**. Si tienes acceso a un solo espacio, debería indicar **Espacios disponibles en Drive · 1**. La prueba confirma la consulta de Drive a través de Apps Script. Para comprobar la edición, espera a que caduque la autorización del navegador y guarda una nota de prueba si tienes permiso de edición.
