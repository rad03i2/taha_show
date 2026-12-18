package com.taha.generator.show;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;
import java.net.HttpURLConnection;
import java.net.URL;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
@CapacitorPlugin(name = "GLPower")
public class GLPowerPlugin extends Plugin {
  // ───── قفل التطبيق: بصمة الإصبع أو نمط/رمز/كلمة سر الهاتف (نافذة أندرويد الرسمية) ─────
  private static final int AUTH = BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

  // secure=true إن وُجد للهاتف قفل (بصمة مسجّلة أو نمط أو رمز أو كلمة سر)
  @PluginMethod
  public void authState(PluginCall call) {
    JSObject r = new JSObject();
    try {
      int c = BiometricManager.from(getContext()).canAuthenticate(AUTH);
      r.put("secure", c == BiometricManager.BIOMETRIC_SUCCESS);
      r.put("code", c);
    } catch (Exception e) {
      r.put("secure", false);
    }
    call.resolve(r);
  }

  @PluginMethod
  public void authenticate(final PluginCall call) {
    final FragmentActivity act = getActivity();
    if (act == null) { call.reject("no activity"); return; }
    final String title = call.getString("title", "فتح التطبيق");
    final String subtitle = call.getString("subtitle", "");
    act.runOnUiThread(new Runnable() {
      @Override public void run() {
        try {
          BiometricPrompt.PromptInfo.Builder b = new BiometricPrompt.PromptInfo.Builder()
              .setTitle(title)
              .setAllowedAuthenticators(AUTH);
          if (!subtitle.isEmpty()) b.setSubtitle(subtitle);
          BiometricPrompt bp = new BiometricPrompt(act, ContextCompat.getMainExecutor(act), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
              JSObject r = new JSObject(); r.put("ok", true); call.resolve(r);
            }
            @Override public void onAuthenticationError(int code, CharSequence msg) {
              JSObject r = new JSObject(); r.put("ok", false); r.put("code", code); r.put("msg", String.valueOf(msg)); call.resolve(r);
            }
          });
          bp.authenticate(b.build());
        } catch (Exception e) {
          call.reject(String.valueOf(e.getMessage()));
        }
      }
    });
  }

  // ───── حفظ ملف في مكان يختاره المستخدم (نافذة «حفظ باسم» الخاصة بأندرويد، بلا أذونات تخزين) ─────
  @PluginMethod
  public void saveFile(PluginCall call) {
    if (call.getString("data", "").isEmpty()) { call.reject("no data"); return; }
    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
    i.addCategory(Intent.CATEGORY_OPENABLE);
    i.setType(call.getString("mime", "application/json"));
    i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "backup.json"));
    startActivityForResult(call, i, "saveResult");
  }

  @ActivityCallback
  private void saveResult(PluginCall call, ActivityResult result) {
    if (call == null) return;
    JSObject r = new JSObject();
    if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
      r.put("saved", false); call.resolve(r); return;
    }
    try {
      OutputStream os = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt");
      if (os == null) { call.reject("no stream"); return; }
      byte[] b = call.getString("data", "").getBytes("UTF-8");
      os.write(b); os.flush(); os.close();
      r.put("saved", true); r.put("bytes", b.length);
      call.resolve(r);
    } catch (Exception e) {
      call.reject(String.valueOf(e.getMessage()));
    }
  }
}
