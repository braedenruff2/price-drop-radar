package app.pricedropradar;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.os.Build;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Self-updater matching Loudbook, Wellness, and Singing Helper:
 * 1. Tries paired PC Link (/v1/app/version.json + PriceDropRadar.apk) first.
 * 2. Falls back to GitHub Releases (braedenruff2/price-drop-radar/releases/latest/download/).
 * Downloads in background, verifies package + versionCode, and installs silently on
 * Android 12+ when the user leaves the app once "Install unknown apps" is allowed.
 */
final class Updater {
    static final String PREFS = "update";
    static final String GITHUB = "https://github.com/braedenruff2/price-drop-radar/releases/latest/download/";
    private static final long CHECK_EVERY_MS = 30 * 60 * 1000L;
    static volatile boolean busy;

    interface Listener { void onUpdateState(); }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static long installedCode(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (Exception e) { return 0; }
    }

    static String installedName(Context c) {
        try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName; }
        catch (Exception e) { return "?"; }
    }

    static int readyCode(Context c) {
        int code = prefs(c).getInt("readyCode", 0);
        if (code <= installedCode(c) || !apk(c, code).exists()) return 0;
        return code;
    }

    static File apk(Context c, int code) { return new File(c.getCacheDir(), "update-" + code + ".apk"); }
    static boolean mayInstall(Context c) { return Build.VERSION.SDK_INT < 26 || c.getPackageManager().canRequestPackageInstalls(); }

    static String status(Context c) {
        SharedPreferences p = prefs(c);
        int r = readyCode(c);
        return "{\"version\":" + Assets.quote(installedName(c))
            + ",\"code\":" + installedCode(c)
            + ",\"ready\":" + (r > 0)
            + ",\"readyName\":" + Assets.quote(r > 0 ? p.getString("readyName", "") : "")
            + ",\"allowed\":" + mayInstall(c)
            + ",\"busy\":" + busy
            + ",\"checked\":" + p.getLong("checked", 0)
            + ",\"error\":" + Assets.quote(p.getString("error", ""))
            + ",\"from\":" + Assets.quote(p.getString("from", "")) + "}";
    }

    static void check(final Context app, final PcLink pc, boolean force, final Listener l) {
        final SharedPreferences p = prefs(app);
        long dt = System.currentTimeMillis() - p.getLong("checked", 0);
        if (busy || (!force && dt >= 0 && dt < CHECK_EVERY_MS)) { if (l != null && !busy) l.onUpdateState(); return; }
        busy = true;
        new Thread(() -> {
            String err = "";
            try {
                boolean ok = false;
                if (pc != null) {
                    try { ok = tryFromPc(app, pc); } catch (Exception ignored) { }
                }
                if (!ok) {
                    try { tryFromGitHub(app, GITHUB); } catch (Exception e) { err = "GitHub: " + e.getMessage(); }
                }
            } finally {
                p.edit().putLong("checked", System.currentTimeMillis()).putString("error", err).apply();
                busy = false;
                if (l != null) l.onUpdateState();
            }
        }, "pdr-update").start();
    }

    private static boolean tryFromPc(Context app, PcLink pc) throws IOException {
        String v = pc.get("/v1/app/version.json", 6000);
        long code = Assets.code(v);
        if (code <= 0) return false;
        String name = Assets.str(v, "name");
        SharedPreferences p = prefs(app);
        if (code <= installedCode(app)) { p.edit().putString("from", "pc").apply(); return true; }
        if (p.getInt("failed:" + code, 0) >= 3) return true;
        File f = apk(app, (int) code), part = new File(f.getPath() + ".part");
        if (Assets.alreadyHave(p.getInt("readyCode", 0), code, f.exists())) return true;
        boolean saved = false;
        try {
            try (OutputStream out = new FileOutputStream(part)) { pc.download("/v1/app/PriceDropRadar.apk", out, 30000); }
            verifyAndPromote(app, part, f, code, name, "pc");
            saved = true;
        } finally { if (!saved) part.delete(); }
        return true;
    }

    private static void tryFromGitHub(Context app, String base) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        download(base + "version.json?t=" + System.currentTimeMillis() / 60000, b);
        String v = b.toString("UTF-8");
        long code = Assets.code(v);
        if (code <= 0) throw new IOException("no version info");
        String name = Assets.str(v, "name");
        SharedPreferences p = prefs(app);
        if (code <= installedCode(app)) { p.edit().putString("from", "github").apply(); return; }
        if (p.getInt("failed:" + code, 0) >= 3) return;
        File f = apk(app, (int) code), part = new File(f.getPath() + ".part");
        if (Assets.alreadyHave(p.getInt("readyCode", 0), code, f.exists())) return;
        boolean saved = false;
        try {
            try (OutputStream out = new FileOutputStream(part)) {
                download(base + "PriceDropRadar.apk?t=" + System.currentTimeMillis() / 60000, out);
            }
            verifyAndPromote(app, part, f, code, name, "github");
            saved = true;
        } finally { if (!saved) part.delete(); }
    }

    private static void verifyAndPromote(Context app, File part, File dest, long code, String name, String from) throws IOException {
        PackageInfo pi = app.getPackageManager().getPackageArchiveInfo(part.getPath(), 0);
        long got = pi == null ? -1 : (Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
        if (!Assets.updateChecksOut(pi == null ? null : pi.packageName, app.getPackageName(), got, code)) {
            throw new IOException("downloaded APK did not match expected package/version");
        }
        if (!part.renameTo(dest)) throw new IOException("could not move downloaded update");
        cleanOld(app, (int) code);
        prefs(app).edit().putInt("readyCode", (int) code)
            .putString("readyName", name == null ? String.valueOf(code) : name)
            .putString("from", from).apply();
    }

    static void download(String url, OutputStream out) throws IOException {
        String current = url;
        for (int hops = 0; hops < 6; hops++) {
            HttpURLConnection c = (HttpURLConnection) new URL(current).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent", "PriceDropRadar-Android");
            c.setConnectTimeout(8000);
            c.setReadTimeout(30000);
            try {
                int code = c.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = c.getHeaderField("Location");
                    if (loc == null || loc.isEmpty()) throw new IOException("HTTP " + code + " without Location");
                    current = new URL(new URL(current), loc).toString();
                    continue;
                }
                if (code != 200) throw new IOException("HTTP " + code);
                try (InputStream in = c.getInputStream()) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                }
                return;
            } finally { c.disconnect(); }
        }
        throw new IOException("Too many redirects");
    }

    private static void cleanOld(Context c, int keep) {
        File[] fs = c.getCacheDir().listFiles();
        if (fs == null) return;
        for (File f : fs) if (f.getName().startsWith("update-") && !f.getName().equals("update-" + keep + ".apk")) f.delete();
    }

    static synchronized boolean install(Context c) {
        int code = readyCode(c);
        if (code == 0 || !mayInstall(c)) return false;
        File f = apk(c, code);
        try {
            PackageInstaller pi = c.getPackageManager().getPackageInstaller();
            for (PackageInstaller.SessionInfo si : pi.getMySessions()) try { pi.abandonSession(si.getSessionId()); } catch (Throwable ignored) { }
            PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            sp.setAppPackageName(c.getPackageName());
            sp.setSize(f.length());
            if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            int id = pi.createSession(sp);
            boolean sent = false;
            try (PackageInstaller.Session s = pi.openSession(id)) {
                try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("PriceDropRadar.apk", 0, f.length())) {
                    byte[] buf = new byte[1 << 16]; int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    s.fsync(out);
                }
                Intent done = new Intent(c, Result.class);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                s.commit(PendingIntent.getBroadcast(c, id, done, flags).getIntentSender());
                sent = true;
            } finally { if (!sent) try { pi.abandonSession(id); } catch (Throwable ignored) { } }
            prefs(c).edit().putString("error", "").apply();
            return true;
        } catch (Throwable t) {
            prefs(c).edit().putString("error", "install: " + t.getMessage()).apply();
            return false;
        }
    }

    public static final class Result extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirm != null) {
                    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (MainActivity.visible) try { c.startActivity(confirm); } catch (Throwable ignored) { }
                    try {
                        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
                        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel("updates", "App updates", NotificationManager.IMPORTANCE_LOW));
                        PendingIntent pi = PendingIntent.getActivity(c, 8, confirm, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, "updates") : new Notification.Builder(c);
                        nm.notify(8, b.setSmallIcon(R.drawable.ic_note).setContentTitle("Price Drop Radar update ready")
                            .setContentText("Tap to install the new version.").setContentIntent(pi).setAutoCancel(true).build());
                    } catch (Throwable ignored) { }
                }
            } else if (st != PackageInstaller.STATUS_SUCCESS) {
                String msg = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                prefs(c).edit().putString("error", "install: " + (msg == null ? "status " + st : msg)).apply();
            }
        }
    }

    static void cancelReadyNotice(Context c) {
        try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(8); } catch (Throwable ignored) { }
    }

    public static final class InstallLater extends BroadcastReceiver {
        private static PendingIntent pi(Context c) {
            return PendingIntent.getBroadcast(c, 11, new Intent(c, InstallLater.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }
        static void schedule(Context c, long afterMs) {
            try {
                android.app.AlarmManager am = (android.app.AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
                am.set(android.app.AlarmManager.ELAPSED_REALTIME, android.os.SystemClock.elapsedRealtime() + afterMs, pi(c));
            } catch (Throwable ignored) { }
        }
        static void cancel(Context c) {
            try { ((android.app.AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancel(pi(c)); } catch (Throwable ignored) { }
        }
        @Override public void onReceive(Context c, Intent i) {
            if (MainActivity.visible || readyCode(c) <= 0 || !mayInstall(c)) return;
            final Context app = c.getApplicationContext();
            final PendingResult r = goAsync();
            new Thread(() -> { try { install(app); } finally { r.finish(); } }, "pdr-install").start();
        }
    }

    public static final class Replaced extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())) return;
            prefs(c).edit().remove("readyCode").remove("readyName").putString("error", "").apply();
            cleanOld(c, -1);
            try {
                NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
                if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel("updates", "App updates", NotificationManager.IMPORTANCE_LOW));
                Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                PendingIntent pi = PendingIntent.getActivity(c, 7, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, "updates") : new Notification.Builder(c);
                nm.notify(7, b.setSmallIcon(R.drawable.ic_note).setContentTitle("Price Drop Radar updated")
                    .setContentText("Now on version " + installedName(c) + ". Tap to open.").setContentIntent(pi).setAutoCancel(true).build());
            } catch (Throwable ignored) { }
        }
    }
}
