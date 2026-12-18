package com.taha.generator.show;

import android.os.Bundle;
import android.view.View;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(GLPowerPlugin.class);
    registerPlugin(GLPrintPlugin.class);
    super.onCreate(savedInstanceState);
    // بلا تمطّط/توهّج عند نهاية التمرير (أندرويد 12 يمطّط الصفحة كلها فيتحرك الشريط السفلي معها)
    try { getBridge().getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER); } catch (Exception e) { /* لا شيء */ }
  }
}
