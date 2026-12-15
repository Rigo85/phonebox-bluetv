# PhoneBox en el Galaxy S21+ · BlueTV y Hirmos

Esta configuración independiente utiliza la aplicación Android y el agente Linux de **PhoneBox**, proyecto de **ersinkoc**. El S21+ muestra el reloj, el pronóstico y las métricas de BlueTV. La tarjeta Hirmos permite controlar la música que suena en la PC Linux. El proyecto original está en <https://github.com/ersinkoc/phonebox>.

![Recreación del Home en el Galaxy S21+ horizontal, con Hirmos a la derecha y las métricas de BlueTV debajo.](./Home-BlueTV-S21.png)

La [plantilla del Home](./Home-BlueTV.plantilla.json) proviene de la página guardada en BlueTV. Conserva su nombre en el editor, **Home · Vista Hirmos**, y las posiciones en horizontal y vertical. El conector completa `{{HIRMOS_URL_LOCAL}}` al generar el archivo de importación. La [referencia visual](./Home-Hirmos-vista.png) ilustra la distribución con datos de muestra.

| Equipo | Qué hace | Cómo se conecta |
|---|---|---|
| BlueTV | Ejecuta el agente de PhoneBox y mide CPU, GPU, RAM y red | Los puertos predeterminados de PhoneBox son `8765` para el editor local y `8766/TCP` para Wi-Fi |
| PC Linux | Reproduce Hirmos en Chrome y sirve la tarjeta al teléfono | El conector detecta su IP por la ruta al servidor y escucha en el puerto que elijas para la tarjeta |
| Galaxy S21+ | Muestra PhoneBox y envía los toques de la tarjeta | Wi-Fi de casa. El cable USB solo hizo falta para instalar el APK desde la PC |

## Uso diario con el S21+ ya emparejado

1. **BlueTV.** Si las métricas de CPU o red se actualizan en el teléfono, el agente ya está funcionando. Si tienes dudas tras un reinicio, ejecuta `ssh usuario@servidor 'pgrep -x PhoneBoxAgent'` desde la PC. Sustituye `usuario@servidor` por el usuario y la dirección que usas para entrar a BlueTV por SSH. Si aparece un número, pasa al paso 2. Si SSH conecta y el comando termina sin mostrar un número, arranca el agente así y deja esa terminal abierta.

   ```bash
   ssh -t usuario@servidor 'cd ~/.local/share/PhoneBox/app && ./PhoneBoxAgent'
   ```

2. **PC donde suena Hirmos.** Abre Hirmos en Chrome, completa la verificación de Cloudflare si aparece y reproduce una canción. Abre otra terminal **en el escritorio de esa PC**, en la carpeta que contiene `probar-home.sh`. Comprueba que `node --version` muestra `v24.x`. Si el conector ya indica **Reproductor conectado**, pasa al teléfono. Para arrancarlo, ejecuta:

   ```bash
   bash probar-home.sh
   ```

   Si aparece una lista de reproductores, elige el número que coincide con tu artista y canción. Espera **Reproductor conectado** y deja abierta esa terminal. Ctrl+C detiene el conector. Para reanudarlo, ejecuta el mismo comando.

3. **S21+.** Conéctalo al Wi-Fi de casa y toca el icono **PhoneBox**. El Home debe mostrar las métricas de BlueTV y el mismo título que suena en la PC. Toca pausa en la tarjeta para comprobar que controla esa reproducción. El teléfono conserva el emparejamiento entre arranques.

### Abrir el editor desde la PC

Para cambiar el diseño, la ciudad o el horario, abre **Chrome en la PC** y pega esta dirección en la barra del navegador: <http://127.0.0.1:8765/>. Si aparece **PhoneBox Settings**, ya puedes editar. El teléfono funciona por Wi-Fi incluso con el editor cerrado.

Si la página no abre, comprueba que el agente de BlueTV está en marcha. Abre una terminal nueva **en la PC** e inicia el túnel con tu destino SSH de BlueTV:

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8765:127.0.0.1:8765 usuario@servidor
```

Cuando el túnel conecta, la terminal suele quedarse en silencio. Déjala abierta y **recarga la dirección en Chrome**. Si SSH dice `Address already in use`, prueba la dirección en Chrome por si ya tenías el túnel abierto. Si al cargarla SSH dice `channel … open failed: connect failed: Connection refused`, revisa el agente en BlueTV.

### Si el Home o la tarjeta de Hirmos fallan

| Qué ves | Qué hacer |
|---|---|
| **PC no conectada** y las métricas dejaron de actualizarse | Comprueba que el S21+ está en el Wi-Fi de casa y que el agente está en marcha en BlueTV. |
| Las métricas funcionan y Hirmos dice **Página no disponible** | Si el conector de la PC indica **Reproductor conectado**, cierra PhoneBox en el S21+ y vuelve a abrirlo. Así recuperamos la tarjeta. Si el conector se detuvo, arráncalo primero. |
| La tarjeta carga, pero muestra otra canción o queda esperando tras cerrar Chrome | Reproduce Hirmos en Chrome, detén el conector con Ctrl+C en su terminal y ejecuta `bash probar-home.sh`. Elige la canción correcta si aparece una lista. Chrome puede compartir la sesión multimedia de Linux (MPRIS) entre pestañas. |
| Al arrancar el conector aparece `process.loadEnvFile is not a function` | Activa Node.js 24 en esa misma terminal. En nuestra PC está instalado en `$HOME/Install/node-24` y se activa con `export PATH="$HOME/Install/node-24/bin:$PATH"`. Comprueba que `node --version` muestra `v24.x` y vuelve a ejecutar `bash probar-home.sh`. |

### Cambiar el horario del reloj nocturno

En el editor de PhoneBox de la PC, abre **General → Modo nocturno**. Con el modo activado, cambia **Desde** y **Hasta** y pulsa **Guardar**. La primera hora indica cuándo aparece el reloj tenue en el S21+ y la segunda cuándo vuelve el Home.

## Restaurar desde cero

Probado con PhoneBox **0.11.3**, Node.js 24 y Python 3 en Linux. En la PC hacen falta `node`, `/usr/bin/python3` con el módulo `dbus` (paquete `python3-dbus` en Ubuntu), `ip` (paquete `iproute2`), SSH y, para la instalación por USB, `adb`. BlueTV utiliza el controlador NVIDIA con `/usr/bin/nvidia-smi`.

En la **PC donde vas a reproducir Hirmos**, abre la carpeta de este repositorio. Si necesitas descargarla, puedes usar `gh repo clone Rigo85/phonebox-bluetv` y luego `cd phonebox-bluetv`. En una copia nueva, ejecuta `cp .env.example .env.local` y edita `.env.local` con estos tres valores. Git excluye ese archivo.

| Campo | Qué poner |
|---|---|
| `BLUETV_IP` | La IPv4 de BlueTV en tu red doméstica. |
| `HIRMOS_HOST` | El dominio de tu instancia de Hirmos, sin protocolo ni ruta. |
| `HIRMOS_CARD_PORT` | El puerto TCP donde la PC servirá la tarjeta al teléfono. |

### 1. Instalar el agente en BlueTV

Descarga el instalador oficial en la PC como `setup.sh`. Desde la carpeta de la descarga, cópialo a BlueTV y ejecútalo con tu usuario. La opción `--no-phone` deja la instalación del APK para la PC donde conectarás el S21+. [Instalador de la versión probada](https://raw.githubusercontent.com/ersinkoc/phonebox/v0.11.3/setup.sh) · [Guía oficial de instalación](https://github.com/ersinkoc/phonebox/blob/v0.11.3/docs/SETUP.md)

```bash
read -r -p 'Destino SSH de BlueTV (usuario@servidor): ' PB_SSH
scp ./setup.sh "${PB_SSH}:phonebox-setup-0.11.3.sh"
ssh -t "$PB_SSH" 'bash ~/phonebox-setup-0.11.3.sh --version 0.11.3 --no-phone'
```

Cuando el agente esté en marcha, sigue [Abrir el editor desde la PC](#abrir-el-editor-desde-la-pc). Usarás ese editor para emparejar el S21+ e importar la plantilla.

### 2. Instalar PhoneBox en el S21+

1. En el teléfono, habilita **Opciones de desarrollador → Depuración USB**. Conéctalo por USB a la PC Linux, desbloquéalo y acepta la autorización de esa PC.
2. Desde la carpeta de este proyecto en la PC, ejecuta el instalador. Busca primero el APK en `Download` del teléfono y, si hace falta, descarga la versión fijada. Comprueba su SHA-256 y la instala con ADB. [APK oficial de PhoneBox 0.11.3](https://github.com/ersinkoc/phonebox/releases/download/v0.11.3/PhoneBox-0.11.3.apk)

   ```bash
   bash instalar-s21.sh
   ```

### 3. Emparejar por Wi-Fi sin usar la cámara

1. En el editor, abre **General → Wi-Fi y Tailscale**, activa la conexión del teléfono sin USB, pulsa **Guardar** y después **Reiniciar para aplicar**.
2. En **Emparejar teléfono por Wi-Fi**, elige **Copiar enlace de emparejamiento** y pásalo a tu S21+. El enlace es de un solo uso y dura cinco minutos.
3. Copia el enlace en el S21+. En PhoneBox para Android, toca el aviso rojo **PC no conectada**, o abre la vista de páginas y toca **Wi-Fi**. Elige **Pegar enlace de emparejamiento**. Compara el código del S21+ con el del editor y confirma. Ya puedes desconectar el cable. [Emparejamiento por Wi-Fi](https://github.com/ersinkoc/phonebox/blob/v0.11.3/docs/SETUP.md#wi-fi--tailscale)

### 4. Recuperar el Home y conectar Hirmos

1. En la PC, inicia Hirmos y ejecuta `bash probar-home.sh` como en [Uso diario](#uso-diario-con-el-s21-ya-emparejado). El conector genera dos archivos en `~/.local/share/phonebox-hirmos/`:

   | Archivo local | Cuándo se usa |
   |---|---|
   | `Home-Hirmos.json` | Contiene la página completa y la dirección privada de la tarjeta. Es el archivo que debes importar al restaurar |
   | `Tarjeta.txt` | Contiene solo la dirección. Sirve para volver a conectar una página que ya tiene tus ajustes |

2. **Instalación nueva.** En el editor de la PC, ve a **Páginas → Importación** y selecciona el `Home-Hirmos.json` generado. En el aviso de código, conserva el comando de la GTX 1650. Si solo tienes las páginas de fábrica y quieres nuestro Home como única página, elige **Aceptar** en el aviso de reemplazo y luego **Guardar**. Cuando quieras conservar páginas propias, **Cancelar** en ese aviso añade el Home al final.
3. **Home ya instalado.** Selecciona la tarjeta Hirmos en el editor, pega la línea de `Tarjeta.txt` en **Dirección de la página web** y guarda. Este camino también sirve después de un cambio de IP de la PC o una reinstalación que genere una clave nueva.
4. Los ajustes generales se restauran en el editor. En **General → Tiempo / Weather** busca tu ciudad y elige Celsius. En **Pantalla**, elige horizontal, reloj de 24 horas con segundos y mantener la pantalla encendida. Usamos el tema predeterminado y la rotación automática de páginas desactivada.

### 5. Comprobar el resultado

| Qué mirar en el S21+ | Resultado esperado |
|---|---|
| Reloj y clima | Hora, fecha y condiciones de la ciudad elegida. **Las próximas horas** ocupa ocho de las doce columnas y usa letra al **165 %** |
| CPU, GPU, RAM y red | Cuatro tarjetas en la fila inferior. La **GTX 1650** actualiza uso y temperatura cada diez segundos. Un uso del 0 % en reposo es normal |
| Hirmos | El título y el artista coinciden con la PC. Toca pausa en el S21+ y comprueba que la música se detiene en la PC. Toca reproducir para reanudar |

Si el emparejamiento falla, comprueba que guardaste y reiniciaste el agente, que ambos equipos están en la misma red y que el S21+ alcanza el puerto Wi-Fi de BlueTV. Si funcionan las métricas pero Hirmos queda en espera, comprueba primero qué canción seleccionaste en la terminal y después que el teléfono alcanza `HIRMOS_CARD_PORT` en la PC. Si la GPU queda vacía, comprueba que conservaste el comando al importar. Puedes contrastar su lectura en BlueTV con:

```bash
nvidia-smi -i 0 --query-gpu=utilization.gpu,temperature.gpu --format=csv,noheader,nounits
```

## Actualizar el respaldo después de cambiar el diseño

1. Guarda los cambios en el editor. En **Páginas**, selecciona el Home y pulsa **Exportar página**. Deja esa descarga fuera del repositorio porque incluye la dirección con la clave de control.
2. En la PC que sirve la tarjeta, ejecuta este comando desde el proyecto, sustituyendo la ruta por la del archivo descargado:

   ```bash
   bash probar-home.sh --actualizar-plantilla "/ruta/a/la/pagina-exportada.json"
   ```

   El comando busca la tarjeta conectada a la dirección de `Tarjeta.txt`, sustituye la dirección por el marcador local y descarta el antiguo HTML de muestra de esa tarjeta. Actualiza la única plantilla del proyecto. Las posiciones, los tamaños y las opciones de los widgets se conservan. Si añades otras integraciones, revisa sus opciones antes de compartir el archivo.
3. Revisa `git diff -- Home-BlueTV.plantilla.json`. Comprueba que la tarjeta contiene `{{HIRMOS_URL_LOCAL}}` y que los cambios corresponden a tu diseño. Para guardar esa plantilla en el repositorio existente, desde la rama `main`:

   ```bash
   git add -- Home-BlueTV.plantilla.json
   git commit --only -m "Actualizar la plantilla del Home" -- Home-BlueTV.plantilla.json
   git push origin main
   ```

En nuestra PC, `git remote -v` muestra `git@github.com:Rigo85/phonebox-bluetv.git`. Si una copia antigua pide usuario y contraseña de GitHub al subir, puedes volver a usar tu clave SSH configurada con `git remote set-url origin git@github.com:Rigo85/phonebox-bluetv.git` y repetir `git push origin main`.

La clave de control, el enlace de emparejamiento, los certificados y la configuración completa del agente se quedan en tus equipos. El conector genera su identidad local en el primer arranque. El S21+ y la PC intercambian metadatos y controles por HTTP en la red doméstica. El pronóstico de PhoneBox consulta Open-Meteo, el agente comprueba versiones en GitHub y el ping configurado en BlueTV mide la latencia a `1.1.1.1`. [Privacidad de PhoneBox](https://github.com/ersinkoc/phonebox/blob/v0.11.3/PRIVACY.md#connections-made-by-default)
