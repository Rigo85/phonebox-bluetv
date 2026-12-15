#!/usr/bin/env bash
set -eu

# Instala en el único Android conectado por USB a esta computadora.
version=0.11.3
apk="PhoneBox-$version.apk"
sha256=8773c440936e4ef7d3e4a9a2c6f6a8e1a460db00c37326718aac48c66f7984a5

if ! serial=$(adb -d get-serialno) || ! adb -s "$serial" get-state | grep -qx device; then
    echo "Conecta el S21+ por USB, desbloquéalo y acepta el aviso de depuración USB en el teléfono." >&2
    exit 1
fi
echo "Teléfono conectado: $(adb -s "$serial" shell getprop ro.product.model)"

carpeta=$(mktemp -d)
trap 'rm -rf -- "$carpeta"' EXIT
cd "$carpeta"
if ! adb -s "$serial" pull "/sdcard/Download/$apk" "$apk" 2>/dev/null; then
    echo "Descargando la APK oficial de PhoneBox $version."
    curl --fail --silent --show-error --location --output "$apk" \
        "https://github.com/ersinkoc/phonebox/releases/download/v$version/$apk"
fi

printf '%s  %s\n' "$sha256" "$apk" | sha256sum --check --status || {
    echo "El archivo difiere de la APK publicada en GitHub. Instalación cancelada." >&2
    exit 1
}
adb -s "$serial" install "$apk"
