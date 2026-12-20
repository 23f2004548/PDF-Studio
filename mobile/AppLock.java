package app.pdfstudio.reader;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.*;

/** Native access gate. No credentials are collected in the renderer. */
final class AppLock {
    static final int REQUEST = 90;
    private final Activity activity;
    private final WebView web;
    private final SharedPreferences settings;
    private final LinearLayout cover;
    private final Button retry;
    private boolean locked, prompting, foreground;
    private enum Request { OPEN, ENABLE, DISABLE }
    private Request request;
    private CancellationSignal signal;

    AppLock(Activity host, FrameLayout root, WebView webView){
        activity=host;
        web=webView;
        settings=host.getSharedPreferences("security",Activity.MODE_PRIVATE);
        cover=new LinearLayout(host);
        cover.setOrientation(LinearLayout.VERTICAL);
        cover.setGravity(Gravity.CENTER);
        cover.setBackgroundColor(0xff171717);
        TextView title=new TextView(host);
        title.setText("PDF Studio is locked");
        title.setTextSize(22);
        title.setTextColor(0xfff3f4f6);
        title.setPadding(0,0,0,32);
        cover.addView(title);
        retry=new Button(host);
        retry.setText("Unlock PDF Studio");
        retry.setOnClickListener(v->authenticate(Request.OPEN));
        cover.addView(retry);
        root.addView(cover);
        setCover(enabled());
        secure();
    }
    boolean enabled(){return settings.getBoolean("enabled",false);}
    boolean blocked(){return locked || prompting;}
    private void secure(){
        int flag=WindowManager.LayoutParams.FLAG_SECURE;
        if(enabled())activity.getWindow().addFlags(flag);
        else activity.getWindow().clearFlags(flag);
    }
    private void setCover(boolean show){
        locked=show;
        web.setVisibility(show?View.INVISIBLE:View.VISIBLE);
        cover.setVisibility(show?View.VISIBLE:View.GONE);
    }
    void resume(){
        foreground=true;
        if(locked&&!prompting)authenticate(Request.OPEN);
    }
    void stop(){
        foreground=false;
        if(enabled())setCover(true);
    }
    void destroy(){if(signal!=null)signal.cancel();}
    void toggle(){
        if(!blocked()&&foreground)authenticate(enabled()?Request.DISABLE:Request.ENABLE);
    }
    private void authenticate(Request op){
        if(prompting||!foreground)return;
        KeyguardManager kg=activity.getSystemService(KeyguardManager.class);
        if(kg==null||!kg.isDeviceSecure()){
            Toast.makeText(activity,"Set a screen lock in Android settings first.",Toast.LENGTH_LONG).show();
            return;
        }
        request=op;
        prompting=true;
        retry.setEnabled(false);
        String label=op==Request.OPEN?"Unlock PDF Studio":op==Request.ENABLE?"Turn on app lock":"Turn off app lock";
        try{
            if(Build.VERSION.SDK_INT>=29){
                signal=new CancellationSignal();
                prompt(label);
            }else{
                Intent confirm=kg.createConfirmDeviceCredentialIntent(label,"Confirm your screen lock");
                if(confirm==null)finish(false);
                else activity.startActivityForResult(confirm,REQUEST);
            }
        }catch(RuntimeException failure){
            finish(false);
            Toast.makeText(activity,"Android authentication unavailable.",Toast.LENGTH_LONG).show();
        }
    }
    private void prompt(String label){
        BiometricPrompt.Builder builder=new BiometricPrompt.Builder(activity).setTitle(label);
        if(Build.VERSION.SDK_INT>=30){
            builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG
                    |BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        }else builder.setDeviceCredentialAllowed(true);
        builder.build().authenticate(signal,activity.getMainExecutor(),new BiometricPrompt.AuthenticationCallback(){
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r){finish(true);}
            @Override public void onAuthenticationError(int code,CharSequence message){finish(false);}
        });
    }
    void credentialResult(boolean ok){
        if(Build.VERSION.SDK_INT<29&&prompting)finish(ok);
    }
    private void finish(boolean success){
        if(!prompting||activity.isDestroyed())return;
        prompting=false;
        signal=null;
        retry.setEnabled(true);
        if(success){
            if(request!=Request.OPEN){
                settings.edit().putBoolean("enabled",request==Request.ENABLE).apply();
                secure();
            }
            setCover(enabled()&&!foreground&&Build.VERSION.SDK_INT>=29);
        }
        if(!locked)web.evaluateJavascript("window.refreshLock?.()",null);
    }
}
