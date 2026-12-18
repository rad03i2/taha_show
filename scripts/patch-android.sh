#!/usr/bin/env bash
# Applies branding & build tweaks to the generated Capacitor android project.
set -euo pipefail
A=android
RES=$A/app/src/main/res
# icons
for d in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  mkdir -p "$RES/mipmap-$d"
  cp branding/res/mipmap-$d/*.png "$RES/mipmap-$d/"
done
mkdir -p "$RES/values"
cat > "$RES/values/ic_launcher_background.xml" <<'X'
<?xml version="1.0" encoding="utf-8"?>
<resources><color name="ic_launcher_background">#0A2342</color></resources>
X
# splash
for f in $(find "$RES" -name 'splash.png'); do cp branding/splash.png "$f"; done
M=$A/app/src/main/AndroidManifest.xml
python3 - "$M" <<'PY'
import sys, xml.etree.ElementTree as ET
p=sys.argv[1]
android='http://schemas.android.com/apk/res/android'
tools='http://schemas.android.com/tools'
ET.register_namespace('android',android)
ET.register_namespace('tools',tools)
r=ET.parse(p)
root=r.getroot()
name='{'+android+'}name'
for element in root.findall('uses-permission'):
    if element.get(name)=='android.permission.INTERNET':
        root.remove(element)
ET.SubElement(root,'uses-permission',{name:'android.permission.INTERNET','{'+tools+'}node':'remove'})
root.find('application').set('{'+android+'}allowBackup','false')
for perm in ['VIBRATE','BLUETOOTH','BLUETOOTH_ADMIN','BLUETOOTH_CONNECT','USE_BIOMETRIC']:
    ET.SubElement(root,'uses-permission',{name:'android.permission.'+perm})
r.write(p,encoding='utf-8',xml_declaration=True)
PY
GL_BUILD=54
# androidx.biometric (قفل التطبيق: بصمة/نمط/رمز الهاتف)
python3 - "$A/app/build.gradle" <<'PY'
import re, sys
p = sys.argv[1]
s = open(p).read()
if 'androidx.biometric' not in s:
    s = re.sub(r'(?m)^dependencies \{', "dependencies {\n    implementation 'androidx.biometric:biometric:1.1.0'", s, count=1)
open(p, 'w').write(s)
PY

# versionCode = build number, so each release is a proper update over the previous one
python3 - "$A/app/build.gradle" "${GL_BUILD:-1}" <<'PY'
import re, sys
p, b = sys.argv[1], sys.argv[2]
s = open(p).read()
s = re.sub(r'versionCode \d+', 'versionCode ' + b, s, count=1)
s = re.sub(r'versionName "[^"]*"', 'versionName "1.2.' + b + '"', s, count=1)
open(p, 'w').write(s)
PY

# native sources (native/droid/*)
J=$A/app/src/main/java/com/taha/generator/show
mkdir -p "$J" "$RES/drawable"
cp native/droid/*.java "$J/"
cp native/droid/ic_stat_bolt.xml "$RES/drawable/"
# صوت إشعارات الهاتف (قناة التنبيهات) = نفس صوت الإشعارات داخل التطبيق
mkdir -p "$RES/raw"
cp www/sounds/notification.wav "$RES/raw/gl_notify.wav"
echo "patched"
