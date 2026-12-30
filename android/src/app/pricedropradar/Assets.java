package app.pricedropradar;

/**
 * Plain-Java helpers (no Android classes, JVM-testable): asset mapping, MIME types,
 * JSON field readers, and LAN + Tailscale IP validation.
 */
final class Assets {
    private Assets() { }
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST + "/";

    static String path(String urlPath) {
        String p = urlPath == null ? "" : urlPath;
        int q = p.indexOf('?'); if (q >= 0) p = p.substring(0, q);
        int h = p.indexOf('#'); if (h >= 0) p = p.substring(0, h);
        while (p.startsWith("/")) p = p.substring(1);
        if (p.isEmpty()) p = "index.html";
        if (p.indexOf('\\') >= 0 || p.indexOf('\0') >= 0) return null;
        for (String seg : p.split("/", -1)) if (seg.equals("..") || seg.equals(".") || seg.isEmpty()) return null;
        return "www/" + p;
    }

    static String mime(String path) {
        String p = path.toLowerCase(java.util.Locale.ROOT);
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".txt")) return "text/plain";
        if (p.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    static boolean isText(String mime) {
        return mime.startsWith("text/") || mime.equals("application/json") || mime.equals("image/svg+xml");
    }

    static boolean ownPage(String host) {
        return host != null && HOST.equalsIgnoreCase(host);
    }

    static String quote(String s) {
        if (s == null) return "null";
        StringBuilder b = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 32 || c == 0x2028 || c == 0x2029) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }

    private static boolean isWs(char c) { return c == ' ' || c == '\t' || c == '\n' || c == '\r'; }

    private static int valueStart(String json, String key) {
        if (json == null || key == null) return -1;
        String needle = "\"" + key + "\"";
        for (int from = 0; ; ) {
            int i = json.indexOf(needle, from); if (i < 0) return -1;
            from = i + needle.length();
            if (i > 0) {
                char prev = json.charAt(i - 1);
                if (prev != '{' && prev != ',' && !isWs(prev)) continue;
            }
            int c = from;
            while (c < json.length() && isWs(json.charAt(c))) c++;
            if (c >= json.length() || json.charAt(c) != ':') continue;
            int j = c + 1;
            while (j < json.length() && isWs(json.charAt(j))) j++;
            return j < json.length() ? j : -1;
        }
    }

    static String num(String json, String key) {
        int j = valueStart(json, key); if (j < 0) return "";
        int k = j;
        while (k < json.length() && (Character.isDigit(json.charAt(k)) || (k == j && json.charAt(k) == '-'))) k++;
        return json.substring(j, k);
    }

    static String str(String json, String key) {
        int j = valueStart(json, key); if (j < 0 || json.charAt(j) != '"') return null;
        StringBuilder b = new StringBuilder();
        for (int i = j + 1; i < json.length(); i++) {
            char c = json.charAt(i);
            if (c == '"') return b.toString();
            if (c == '\\') {
                if (++i >= json.length()) return null;
                char e = json.charAt(i);
                if (e == '"' || e == '\\' || e == '/') b.append(e);
                else if (e == 'b') b.append('\b');
                else if (e == 'f') b.append('\f');
                else if (e == 'n') b.append('\n');
                else if (e == 'r') b.append('\r');
                else if (e == 't') b.append('\t');
                else return null;
            } else b.append(c);
        }
        return null;
    }

    static long code(String json) {
        try { long c = Long.parseLong(num(json, "code")); return c > 0 ? c : -1; }
        catch (NumberFormatException e) { return -1; }
    }

    static boolean updateChecksOut(String pkg, String ours, long gotCode, long wantCode) {
        return ours != null && ours.equals(pkg) && gotCode == wantCode;
    }

    static boolean alreadyHave(int readyCode, long code, boolean fileExists) {
        return readyCode > 0 && readyCode == code && fileExists;
    }

    /** Private LAN (RFC 1918) or Tailscale CGNAT (100.64.0.0/10) IPv4 address. */
    static boolean privateOrTailscaleIp(String ip) {
        if (ip == null || !ip.matches("\\d{1,3}(\\.\\d{1,3}){3}")) return false;
        String[] p = ip.split("\\.");
        int a = Integer.parseInt(p[0]), b = Integer.parseInt(p[1]);
        for (String x : p) if (Integer.parseInt(x) > 255) return false;
        if (Integer.parseInt(p[3]) == 0 || Integer.parseInt(p[3]) == 255) return false;
        return a == 10
            || (a == 172 && b >= 16 && b <= 31)
            || (a == 192 && b == 168)
            || (a == 100 && b >= 64 && b <= 127);
    }
}
