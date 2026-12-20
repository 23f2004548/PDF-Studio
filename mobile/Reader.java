package app.pdfstudio.reader;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;

public class Reader extends Activity {
    private ValueCallback<Uri[]> picker;
    private WebView view;
    private AppLock lock;
    private Uri capture;
    private static final int GRANT=Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private void releaseCapture(){
        if(capture==null)return;
        revokeUriPermission(capture,GRANT);
        try{Capture.file(this,capture).delete();}catch(IOException ignored){}
        capture=null;
    }
    private volatile byte[] pending;
    private static final String HOME = "https://studio.invalid/";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String[] old=getCacheDir().list();
        if(old!=null) for(String path:old) if(path.matches("scan-[a-f0-9-]{36}[.]jpg")){
            File file=new File(getCacheDir(),path);
            if(System.currentTimeMillis()-file.lastModified()>3600000)file.delete();
        }
        view = new WebView(this);
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.addView(view);
        lock=new AppLock(this,root,view);
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),
                i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req){
                Uri u = req.getUrl();
                if(u.toString().startsWith(HOME) && !u.getPath().contains("..")){
                    String path = u.getPath().substring(1);
                    String type = path.endsWith(".html") ? "text/html" :
                        path.endsWith(".js") ? "application/javascript" :
                        path.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
                    try { return new WebResourceResponse(type,null,getAssets().open(path)); }
                    catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p){
                if(picker!=null) picker.onReceiveValue(null);
                picker=cb;
                boolean image=false;
                for(String accept:p.getAcceptTypes()) if(accept.startsWith("image/")) image=true;
                if(image && p.isCaptureEnabled()){
                    releaseCapture();
                    capture=Uri.parse("content://"+Capture.AUTH+"/scan-"+java.util.UUID.randomUUID()+".jpg");
                    Intent camera=new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
                        .putExtra(android.provider.MediaStore.EXTRA_OUTPUT,capture).addFlags(GRANT);
                    camera.setClipData(android.content.ClipData.newRawUri("Scan",capture));
                    try{startActivityForResult(camera,3);}
                    catch(android.content.ActivityNotFoundException|SecurityException ex){
                        releaseCapture();picker.onReceiveValue(null);picker=null;
                        notice("Camera unavailable. Add an existing photo instead.");
                    }
                    return true;
                }
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(image?"image/*":"application/pdf").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,p.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                startActivityForResult(intent,1);
                return true;
            }
        });
        view.addJavascriptInterface(new Object(){
            @JavascriptInterface public boolean lockEnabled(){return lock.enabled();}
            @JavascriptInterface public void toggleLock(){runOnUiThread(lock::toggle);}
            @JavascriptInterface public void clearShot(){runOnUiThread(Reader.this::releaseCapture);}
            @JavascriptInterface public synchronized boolean save(String data){
                return write(data,"pdf");
            }
            @JavascriptInterface public synchronized boolean write(String data,String format){
                String mime="png".equals(format)?"image/png":"jpg".equals(format)?"image/jpeg":"application/pdf";
                String ext=mime.startsWith("image/")?format:"pdf";
                if(pending!=null || data.length()>48000000) return false;
                pending=android.util.Base64.decode(data,0);
                runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                    .putExtra(Intent.EXTRA_TITLE,"PDF Studio export."+ext),2));
                return true;
            }
        },"Studio");
        view.loadUrl(HOME+"index.html");
    }

    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==AppLock.REQUEST){
            lock.credentialResult(result==RESULT_OK);
            return;
        }
        boolean ok=result==RESULT_OK && data!=null;
        if(code==3 && picker!=null){
            boolean ready=false;
            if(capture!=null){
                revokeUriPermission(capture,GRANT);
                try{ready=result==RESULT_OK && Capture.file(this,capture).length()>0;}
                catch(IOException ignored){}
            }
            picker.onReceiveValue(ready?new Uri[]{capture}:null);
            picker=null;
            if(!ready)releaseCapture();
        }else if(code==1 && picker!=null){
            Uri[] files=null;
            if(ok && data.getClipData()!=null){
                files=new Uri[data.getClipData().getItemCount()];
                for(int i=0;i<files.length;i++) files[i]=data.getClipData().getItemAt(i).getUri();
            }else if(ok && data.getData()!=null) files=new Uri[]{data.getData()};
            picker.onReceiveValue(files);
            picker=null;
        }else if(code==2){
            byte[] bytes=pending;
            pending=null;
            if(ok && bytes!=null) new Thread(()->{
                try(OutputStream out=getContentResolver().openOutputStream(data.getData(),"wt")){
                    out.write(bytes);
                }catch(Exception e){notice("Could not save file");return;}
                notice("File saved");
            }).start();
        }
    }
    private void notice(String text){
        runOnUiThread(()->Toast.makeText(this,text,Toast.LENGTH_SHORT).show());
    }
    @Override protected void onResume(){super.onResume();lock.resume();}
    @Override protected void onStop(){lock.stop();super.onStop();}
    @Override protected void onDestroy(){lock.destroy();super.onDestroy();}
    @Override public void onBackPressed(){
        if(lock.blocked()){moveTaskToBack(true);return;}
        view.evaluateJavascript("window.back ? window.back() : false",r->{if(!"true".equals(r)) finish();});
    }
}
