package com.bdstudios.app;

import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "MediaSaver")
public class MediaSaverPlugin extends Plugin {
    private final Object saveLock = new Object();
    private OutputStream activeOutput;
    private Uri activeMediaUri;
    private File activeLegacyFile;
    private String activeFileName;

    @PluginMethod
    public void beginSave(PluginCall call) {
        synchronized (saveLock) {
            if (activeOutput != null) {
                call.reject("A file is already being saved.");
                return;
            }

            String fileName = sanitizeFileName(call.getString("fileName"));
            String mimeType = call.getString("mimeType", "application/octet-stream");
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                    values.put(
                        MediaStore.MediaColumns.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/BD Studios"
                    );
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                    Uri uri = getContext().getContentResolver().insert(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        values
                    );
                    if (uri == null) {
                        call.reject("Android could not create the export file.");
                        return;
                    }
                    activeOutput = getContext().getContentResolver().openOutputStream(uri, "w");
                    if (activeOutput == null) {
                        getContext().getContentResolver().delete(uri, null, null);
                        call.reject("Android could not open the export file.");
                        return;
                    }
                    activeMediaUri = uri;
                } else {
                    File downloads = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (downloads == null) {
                        call.reject("Android storage is unavailable.");
                        return;
                    }
                    File folder = new File(downloads, "BD Studios");
                    if (!folder.exists() && !folder.mkdirs()) {
                        call.reject("Android could not create the export folder.");
                        return;
                    }
                    File file = new File(folder, fileName);
                    activeOutput = new FileOutputStream(file, false);
                    activeLegacyFile = file;
                }

                activeFileName = fileName;
                JSObject result = new JSObject();
                result.put("fileName", fileName);
                call.resolve(result);
            } catch (Exception error) {
                clearActiveSave(false);
                call.reject("Could not start saving the export.", null, error);
            }
        }
    }

    @PluginMethod
    public void writeChunk(PluginCall call) {
        String encoded = call.getString("base64");
        if (encoded == null) {
            call.reject("The export chunk is missing.");
            return;
        }

        synchronized (saveLock) {
            if (activeOutput == null) {
                call.reject("There is no export file open.");
                return;
            }
            try {
                activeOutput.write(Base64.decode(encoded, Base64.DEFAULT));
                call.resolve();
            } catch (Exception error) {
                clearActiveSave(false);
                call.reject("Could not write the export file.", null, error);
            }
        }
    }

    @PluginMethod
    public void finishSave(PluginCall call) {
        synchronized (saveLock) {
            if (activeOutput == null) {
                call.reject("There is no export file open.");
                return;
            }
            try {
                activeOutput.flush();
                activeOutput.close();
                activeOutput = null;

                String savedUri;
                if (activeMediaUri != null) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContext().getContentResolver().update(activeMediaUri, values, null, null);
                    savedUri = activeMediaUri.toString();
                } else {
                    savedUri = activeLegacyFile == null ? "" : Uri.fromFile(activeLegacyFile).toString();
                }

                JSObject result = new JSObject();
                result.put("uri", savedUri);
                result.put("fileName", activeFileName);
                result.put(
                    "location",
                    activeMediaUri != null
                        ? "Downloads/BD Studios/" + activeFileName
                        : activeLegacyFile == null ? "Downloads/BD Studios" : activeLegacyFile.getAbsolutePath()
                );
                activeMediaUri = null;
                activeLegacyFile = null;
                activeFileName = null;
                call.resolve(result);
            } catch (Exception error) {
                clearActiveSave(false);
                call.reject("Could not finish saving the export.", null, error);
            }
        }
    }

    @PluginMethod
    public void cancelSave(PluginCall call) {
        synchronized (saveLock) {
            clearActiveSave(true);
            call.resolve();
        }
    }

    private void clearActiveSave(boolean deleteFile) {
        try {
            if (activeOutput != null) activeOutput.close();
        } catch (Exception ignored) {
            // Best-effort cleanup after a failed or cancelled write.
        }
        activeOutput = null;

        if (deleteFile) {
            try {
                if (activeMediaUri != null) {
                    getContext().getContentResolver().delete(activeMediaUri, null, null);
                } else if (activeLegacyFile != null) {
                    activeLegacyFile.delete();
                }
            } catch (Exception ignored) {
                // Best-effort cleanup after a failed or cancelled write.
            }
        }

        activeMediaUri = null;
        activeLegacyFile = null;
        activeFileName = null;
    }

    private String sanitizeFileName(String value) {
        String safe = value == null ? "bd-studios-export" : value.trim();
        safe = safe.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        if (safe.isEmpty() || safe.equals("." ) || safe.equals("..")) {
            safe = "bd-studios-export";
        }
        return safe;
    }
}
