package app.pdfstudio.reader;

import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

// Private provider. The system camera receives a temporary grant for one JPEG.
public class Capture extends ContentProvider {
    static final String AUTH="app.pdfstudio.reader.capture";
    static File file(Context context,Uri uri) throws FileNotFoundException {
        if(uri==null || !AUTH.equals(uri.getAuthority()) ||
           !uri.getPath().matches("/scan-[a-f0-9-]{36}\\.jpg")) throw new FileNotFoundException();
        return new File(context.getCacheDir(),uri.getLastPathSegment());
    }
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){return "image/jpeg";}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(getContext(),uri),ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri,String[] projection,String filter,String[] args,String order){
        try{
            File f=file(getContext(),uri);
            if(projection==null) projection=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
            MatrixCursor result=new MatrixCursor(projection);
            MatrixCursor.RowBuilder row=result.newRow();
            for(String col:projection){
                if(OpenableColumns.DISPLAY_NAME.equals(col)) row.add(f.getName());
                else if(OpenableColumns.SIZE.equals(col)) row.add(f.length());
                else row.add(null);
            }
            return result;
        }catch(FileNotFoundException ex){return null;}
    }
    @Override public int delete(Uri uri,String filter,String[] args){return 0;}
    @Override public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues values,String filter,String[] args){return 0;}
}
