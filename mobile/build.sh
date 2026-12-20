#!/bin/bash
set -eu
cd "$(dirname "$0")"
tools="$ANDROID_HOME/build-tools/35.0.0"
jar="$ANDROID_HOME/platforms/android-35/android.jar"
pdf=../ui/node_modules/pdfjs-dist
rm -rf out
mkdir -p out/classes out/assets
cp node_modules/tesseract.js/dist/{worker.min.js,tesseract.min.js,*.LICENSE.txt} out/assets/
cp node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js out/assets/
cp node_modules/tesseract.js-core/LICENSE out/assets/tesseract-license.txt
gzip -dc node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz > out/assets/eng.traineddata
vendor=node_modules/@neslinesli93/qpdf-wasm
cp assets/index.html assets/process.js "$vendor"/dist/qpdf.{js,wasm} out/assets/
cp "$vendor/LICENSE" out/assets/qpdf-wrapper-license.txt
cp "$pdf"/legacy/build/pdf.min.mjs out/assets/pdf.js
cp "$pdf"/legacy/build/pdf.worker.min.mjs out/assets/worker.js
cp -r "$pdf"/{cmaps,standard_fonts,wasm,LICENSE} out/assets/
../ui/node_modules/.bin/esbuild app.js --bundle --external:./pdf.js --format=esm --minify --outfile=out/assets/app.js
javac -source 8 -target 8 -classpath "$jar" -d out/classes Reader.java Capture.java AppLock.java
"$tools/d8" --lib "$jar" --min-api 26 --output out out/classes/app/pdfstudio/reader/*.class
"$tools/aapt" package -f -M AndroidManifest.xml -I "$jar" -S res -A out/assets -F out/raw.apk
(cd out && "$tools/aapt" add raw.apk classes.dex)
"$tools/zipalign" -f 4 out/raw.apk out/aligned.apk
"$tools/apksigner" sign --ks "${KEYSTORE:?Set KEYSTORE}" --out out/PDF-Studio-1.6.apk out/aligned.apk
"$tools/apksigner" verify --verbose out/PDF-Studio-1.6.apk
