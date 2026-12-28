# Compartidos en Los Dinero

Cada persona usa su cuenta y su propia implementación de Apps Script, asociada al proyecto de Google Cloud de Los Dinero. El permiso `drive.file` limita el acceso a los archivos que esa cuenta ha autorizado para la app. No compartas la URL de tu implementación, claves ni códigos de vinculación.

## Actualizar una conexión existente

1. Revisa qué dispositivos tienes vinculados. Todos ellos podrán sincronizar los espacios de esta cuenta. Si ya no controlas alguno, ejecuta `desvincularDispositivos` y vuelve a vincular solo los que utilices.
2. En el proyecto de Atajos, sustituye el contenido de `Conexion.gs` por [esta versión](Conexion.gs). Conserva el archivo del atajo, su función `doPost(e)` y las propiedades del script.
3. En **Configuración del proyecto**, activa la visualización de `appsscript.json`. En el array `oauthScopes` añade `"https://www.googleapis.com/auth/drive.file"` sin eliminar las entradas existentes, incluidas `https://www.googleapis.com/auth/drive.appdata` y `https://www.googleapis.com/auth/script.external_request`. Si el proyecto usa permisos automáticos, incluye también los que ya usa el atajo al definir la lista explícita.
4. Guarda, elige `comprobarCompartidos` y pulsa **Ejecutar**. Acepta el permiso de Google. El registro solo muestra el número de espacios visibles. Si faltan espacios, comprueba la cuenta, el proyecto de Cloud y que hayas abierto la invitación en Los Dinero.
5. En **Implementar → Gestionar implementaciones** edita la aplicación web con el lápiz. Elige **Nueva versión** y pulsa **Implementar**. Mantén su URL terminada en `/exec`. No hace falta generar otro código si conservaste las vinculaciones.
6. Con la app actualizada abre **Sincronización y copias → Conexión automática → Comprobar compartidos**. Este botón prueba Apps Script incluso si el navegador aún tiene autorización directa.

Si empiezas desde cero, sigue primero los pasos de **Conexión automática** para añadir el archivo y la línea de `doPost`. Añade el permiso del paso 3 antes de implementar y después vincula el dispositivo.

## Comprobar el resultado

Abre un espacio de prueba autorizado. Cuando caduque la autorización del navegador, vuelve a abrirlo y guarda una nota. Confirma el cambio desde otro dispositivo. Con un lector, verifica que solo se permite consultar. El selector de archivos de Google, la creación de espacios compartidos y la gestión de permisos siguen usando la autorización directa.

Las consultas automáticas se realizan mientras la aplicación está visible. No se necesitan activadores periódicos. Si Google revoca los permisos del proyecto o el propietario retira tu acceso, la app deja de poder sincronizar esos datos.

## Pruebas locales

Ejecuta `node tests/shared.mjs` desde la raíz. Las pruebas simulan Drive y Apps Script. Verifican también que el código incluido en la aplicación coincide con `Conexion.gs`. Si modificas el módulo incluido en `index.html`, actualiza su hash en la política de seguridad y usa el mismo identificador de versión en el HTML y en `sw.js`.

## Órbita

Órbita funciona por separado en [su propia dirección](https://zarzu98.github.io/los-dinero/orbita/). Abre Ajustes → General → Conectar Google Drive y elige qué copia conservar. La primera vez guarda la copia local. En otros dispositivos elige «Usar Drive» si quieres recuperar lo que ya guardaste. Revisa antes el contenido local y exporta una copia si lo necesitas.

La sesión de Google y el historial de Órbita son independientes de Los Dinero. El acceso directo de Google funciona sin Apps Script. Para mantener la sincronización de Órbita cuando caduque el acceso de Google, actualiza el archivo Conexion.gs en el mismo proyecto y publica la nueva versión de la implementación. No cambies la URL de Los Dinero. Guarda una primera versión de Órbita en Drive, ejecuta vincularOrbita y utiliza la propiedad LD_ORBITA en Ajustes → Google Drive → Conexión automática con Apps Script. El código caduca en 15 minutos. No lo compartas. La función desvincularDispositivos revoca las vinculaciones de ambas aplicaciones.

El intercambio de movimientos es opcional, con autorización por envío. Actívalo en la pestaña Opciones de desarrollador de Perfil y datos en Los Dinero y de Ajustes en Órbita. Abre Pagos en Órbita y elige Conectar con Los Dinero. Las facturas se abren en la aplicación financiera, con sus permisos originales. Al volver a compartir el movimiento se actualiza su estado. Completar una tarea nunca registra un pago.

### Memoria IA

Abre [Memoria IA](https://zarzu98.github.io/los-dinero/orbita/#memoria) y pulsa **Guardar chat**. Pega texto o elige un archivo TXT, MD o JSON (hasta 50 MB por archivo). Para ChatGPT y Claude, descomprime la exportación y elige el JSON de conversaciones. Si hay varias, selecciona una. Se lee el texto de la rama activa de ChatGPT o los mensajes de texto de Claude. Revisa el resultado y quita datos sensibles antes de guardar. Para conversaciones largas, guarda solo un resumen si el navegador se queda sin espacio.

Puedes asociar el chat a un proyecto y convertir las decisiones en una tarea editable. Los chats se incluyen en la copia de Órbita y en su sincronización privada de Drive, si está activa. Órbita no tiene acceso automático al historial de otras aplicaciones.

Para retomar el trabajo, selecciona uno o varios chats y revisa el contexto. Al principio se incluyen los títulos, el origen, la fecha de guardado y los resúmenes. El texto completo es opcional. Copia el resultado en otra IA o crea un documento en Mi unidad con la cuenta elegida. Para consultarlo por enlace, la IA debe tener acceso al documento mediante su conexión con Google Drive. Cada documento es independiente, no se actualiza al cambiar el chat y debe eliminarse desde Drive. No se crean enlaces públicos.
