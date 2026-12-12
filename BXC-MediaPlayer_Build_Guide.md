# BXC-MediaPlayer — Build Guide

**BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.**

Guía para compilar, firmar, instalar y publicar BXC-MediaPlayer desde el código fuente.

## 1. Requisitos

| Herramienta | Versión usada | Notas |
|---|---|---|
| Node.js | 18 o superior (probado con 22) | incluye npm |
| Apache Cordova CLI | 12.0.0 | `npm i -g cordova@12` |
| cordova-android | 13.0.0 | se instala con `npm install` (devDependency) |
| JDK | 17 (Temurin 17.0.21) | `JAVA_HOME` debe apuntar al JDK 17 |
| Android SDK | platform `android-34`, `build-tools;34.0.0`, `platform-tools`, `cmdline-tools;latest` | `ANDROID_HOME` / `ANDROID_SDK_ROOT` |
| Gradle | 8.7 | cordova-android usa su propio wrapper; un Gradle en PATH ayuda en el primer build |
| Git | cualquiera | |

Dependencias nativas (las descarga Gradle desde Maven Central/Google): `androidx.media3:media3-exoplayer`,
`media3-session`, `media3-ui` 1.4.1, `androidx.webkit:webkit` 1.6.0, `androidx.core:core` 1.13.1,
`kotlin-stdlib-jdk7/jdk8` 1.8.22 (alinea versiones de Kotlin para evitar clases duplicadas).

### Instalar el Android SDK sin Android Studio (Windows, ejemplo)

```powershell
# 1) Descarga "Command line tools only" de https://developer.android.com/studio y descomprime en
#    C:\android-sdk\cmdline-tools\latest
$env:ANDROID_HOME = "C:\android-sdk"; $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:JAVA_HOME = "C:\jdk-17"
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
sdkmanager --licenses
sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0"
```

## 2. Obtener el código e instalar dependencias

```bash
git clone https://github.com/jaimezegpi/BXC-MediaPlayer.git
cd BXC-MediaPlayer
npm install                 # cordova-android + plugin local (file:native/cordova-plugin-bxc-media)
cordova prepare android     # crea platforms/ y plugins/ (no se versionan)
cordova requirements android
```

## 3. Compilar

```bash
cordova build android                                   # debug → platforms/android/app/build/outputs/apk/debug/app-debug.apk
cordova build android --release -- --packageType=apk    # release (requiere firma, ver §4)
```

Equivalentes: `npm run build:debug` y `npm run build:release`.

Tras modificar el plugin nativo (`native/cordova-plugin-bxc-media`), reinstálalo:

```bash
bash scripts/refresh-plugin.sh
```

(En Windows cordova-lib interpreta mal rutas relativas locales; el script usa la ruta absoluta.)

## 4. Firma (release)

Las actualizaciones in-app y de Android **exigen la misma clave** en todas las versiones. Guarda el keystore y su
contraseña fuera del repositorio y haz copia de seguridad: si se pierde, los usuarios tendrán que desinstalar para
instalar una versión firmada con otra clave.

Crear la clave (una sola vez):

```bash
keytool -genkeypair -v -keystore bxc-mediaplayer-release.jks -alias bxcmediaplayer \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=BXC Jaime A. Zegpi B., OU=BXC, O=BXC, C=CL"
```

Crear `build.json` en la raíz (está en `.gitignore`, **nunca** se sube):

```json
{
  "android": {
    "release": {
      "keystore": "C:/ruta/segura/bxc-mediaplayer-release.jks",
      "storePassword": "********",
      "alias": "bxcmediaplayer",
      "password": "********",
      "keystoreType": "jks",
      "packageType": "apk"
    }
  }
}
```

Compilar y verificar:

```bash
cordova build android --release -- --packageType=apk
java -jar $ANDROID_HOME/build-tools/34.0.0/lib/apksigner.jar verify --print-certs \
  platforms/android/app/build/outputs/apk/release/app-release.apk
cp platforms/android/app/build/outputs/apk/release/app-release.apk dist/BXC-MediaPlayer.apk
```

## 5. Instalar

- **USB**: activa *Opciones de desarrollador → Depuración USB* y ejecuta
  `adb install -r dist/BXC-MediaPlayer.apk`.
- **Manual**: copia el APK al teléfono, ábrelo y permite “Instalar apps desconocidas”.
- **Emulador**: `cordova run android --emulator` (requiere un AVD con aceleración por hardware: WHPX/AEHD en Windows).

## 6. Publicar una versión (actualizable desde GitHub)

1. Sube la versión en `config.xml`: `version="1.0.1"` y `android-versionCode="10001"` (siempre creciente).
2. Compila y firma el release (§4).
3. Crea el tag y el release con el APK adjunto (el nombre del asset debe terminar en `.apk`):
   ```bash
   git tag v1.0.1 && git push origin v1.0.1
   # Interfaz web: GitHub → Releases → Draft a new release → tag v1.0.1 → adjuntar BXC-MediaPlayer.apk
   ```
4. **Automático (opcional)**: `.github/workflows/release.yml` compila y publica el APK al empujar un tag `v*`.
   Requiere los *secrets* del repositorio:
   - `BXC_KEYSTORE_BASE64` — el `.jks` en base64 (`base64 -w0 bxc-mediaplayer-release.jks`)
   - `BXC_KEYSTORE_PASSWORD` — contraseña del keystore y de la clave
   - `BXC_KEY_ALIAS` — `bxcmediaplayer`
   - Variable de repositorio (no secret) `BXC_RELEASE_CI` = `true` para activar el workflow; sin ella no se ejecuta.

Las apps instaladas detectan la nueva versión en su chequeo diario o en *Settings → Actualizaciones*.

## 7. Regenerar iconos

```bash
npm run icons      # instala @resvg/resvg-js temporalmente y genera res/** y BXC-MediaPlayer_Icon.png desde res/icon/bxc-icon.svg
```

## 8. Probar la interfaz en un navegador

`www/` funciona en un navegador de escritorio con un motor web (HTMLMediaElement + Web Audio) que imita la API
nativa, útil para desarrollar la UI:

```bash
npx http-server www -p 8787    # o cualquier servidor estático con soporte de Range
```

En el navegador no existen el servicio en segundo plano, el ecualizador nativo, MediaStore ni los widgets.

## 9. Solución de problemas

| Síntoma | Causa / solución |
|---|---|
| `Duplicate class kotlin.collections.jdk8...` | Versiones de Kotlin mezcladas: el plugin fija `kotlin-stdlib-jdk7/jdk8 1.8.22`. Ejecuta `cordova clean android`. |
| `Failed to fetch plugin ./native/...@1.0.0` | Ruta relativa en Windows: usa `bash scripts/refresh-plugin.sh` (ruta absoluta). |
| `JAVA_HOME is set to an invalid directory` / errores de clase 61 | Usa JDK 17 (no 8 ni 21). |
| `No installed build tools found` | `sdkmanager "build-tools;34.0.0"`. |
| `Could not find an installed version of Gradle` | Instala Gradle 8.7 y agrégalo al PATH, o define `CORDOVA_ANDROID_GRADLE_DISTRIBUTION_URL`. |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | El APK está firmado con otra clave que la instalada: desinstala la app o usa la clave original. |
| La música se corta en segundo plano | Excluye la app de la optimización de batería (*Settings → Reproducción*). Algunos fabricantes (Xiaomi, Huawei, Samsung) requieren además “Inicio automático”. |
| El ecualizador aparece “no disponible” | Algunos dispositivos no exponen `audiofx` a apps: inicia la reproducción y reintenta. |
| El APK no se actualiza desde la app | Revisa que el release tenga un asset `.apk`, que el tag sea mayor que la versión instalada y que la app tenga permiso “Instalar apps desconocidas”. |
