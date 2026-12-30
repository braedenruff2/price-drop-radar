package app.pricedropradar;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Talks to Price Drop Radar's PC Link server (pc/pdr_pc.mjs) using the exact same
 * pinned-HTTPS + PBKDF2 pairing + multi-PC failover security model as Wellness.
 */
final class PcLink {
    static final int PORT = 8790;
    static final int DISCOVERY_PORT = 8791;
    static final String SALT = "pdr-pair-v1";

    final String host;
    final int port;
    final String fp;
    final String token;
    final String name;
    PcLink next;

    PcLink(String host, int port, String fp, String token, String name) {
        this.host = host; this.port = port; this.fp = fp; this.token = token; this.name = name;
    }

    List<PcLink> list() {
        List<PcLink> out = new ArrayList<>();
        for (PcLink l = this; l != null && out.size() < 10; l = l.next) out.add(l);
        return out;
    }

    static PcLink chain(List<PcLink> pcs) {
        for (int i = 0; i < pcs.size(); i++) pcs.get(i).next = i + 1 < pcs.size() ? pcs.get(i + 1) : null;
        return pcs.isEmpty() ? null : pcs.get(0);
    }

    static List<PcLink> withPaired(List<PcLink> pcs, PcLink pc) {
        List<PcLink> out = new ArrayList<>(pcs);
        boolean put = false;
        for (int i = 0; i < out.size(); i++) {
            if (out.get(i).fp.equals(pc.fp)) { out.set(i, pc); put = true; }
        }
        if (!put) out.add(pc);
        return out;
    }

    static String encode(List<PcLink> pcs) {
        StringBuilder b = new StringBuilder();
        for (PcLink l : pcs) {
            if (b.length() > 0) b.append('\n');
            b.append(enc(l.host)).append('\t').append(l.port).append('\t').append(enc(l.fp)).append('\t').append(enc(l.token)).append('\t').append(enc(l.name));
        }
        return b.toString();
    }

    static List<PcLink> decode(String s) {
        List<PcLink> out = new ArrayList<>();
        if (s == null) return out;
        for (String line : s.split("\n")) {
            String[] f = line.split("\t", -1);
            if (f.length != 5) continue;
            try { out.add(new PcLink(dec(f[0]), Integer.parseInt(f[1]), dec(f[2]), dec(f[3]), dec(f[4]))); }
            catch (RuntimeException ignored) { }
        }
        return out;
    }

    static String toJsonArray(List<PcLink> pcs) {
        StringBuilder b = new StringBuilder("[");
        for (int i = 0; i < pcs.size(); i++) {
            PcLink p = pcs.get(i);
            if (i > 0) b.append(',');
            b.append("{\"host\":").append(Assets.quote(p.host))
             .append(",\"port\":").append(p.port)
             .append(",\"fp\":").append(Assets.quote(p.fp))
             .append(",\"name\":").append(Assets.quote(p.name)).append('}');
        }
        return b.append(']').toString();
    }

    private static String enc(String s) {
        try { return java.net.URLEncoder.encode(s == null ? "" : s, "UTF-8"); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
    private static String dec(String s) {
        try { return java.net.URLDecoder.decode(s, "UTF-8"); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static byte[] deriveKey(String code) throws IOException {
        try {
            String clean = code.toUpperCase(java.util.Locale.ROOT).replaceAll("[^A-Z0-9]", "");
            PBEKeySpec spec = new PBEKeySpec(clean.toCharArray(), SALT.getBytes(StandardCharsets.UTF_8), 100_000, 256);
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (Exception e) { throw new IOException("key derivation failed", e); }
    }

    private static String hmacB64Url(byte[] key, String msg) throws IOException {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(msg.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) { throw new IOException("hmac failed", e); }
    }

    private static String sha256Hex(byte[] bytes) throws IOException {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(bytes);
            StringBuilder sb = new StringBuilder(64);
            for (byte x : d) sb.append(String.format("%02x", x & 0xff));
            return sb.toString();
        } catch (Exception e) { throw new IOException("sha256 failed", e); }
    }

    private static HttpsURLConnection open(String host, int port, String path, final String expectedFp, final String[] learnedFp, int timeoutMs) throws IOException {
        try {
            SSLContext sc = SSLContext.getInstance("TLS");
            sc.init(null, new TrustManager[]{ new X509TrustManager() {
                public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                public void checkClientTrusted(X509Certificate[] c, String a) { }
                public void checkServerTrusted(X509Certificate[] chain, String a) throws java.security.cert.CertificateException {
                    if (chain == null || chain.length == 0) throw new java.security.cert.CertificateException("no cert");
                    try {
                        String got = sha256Hex(chain[0].getEncoded());
                        if (expectedFp != null && !expectedFp.equalsIgnoreCase(got)) {
                            throw new java.security.cert.CertificateException("PC certificate mismatch");
                        }
                        if (learnedFp != null && learnedFp.length > 0) learnedFp[0] = got;
                    } catch (IOException e) {
                        throw new java.security.cert.CertificateException(e);
                    }
                }
            }}, new SecureRandom());
            HttpsURLConnection c = (HttpsURLConnection) new URL("https://" + host + ":" + port + path).openConnection();
            c.setSSLSocketFactory(sc.getSocketFactory());
            c.setHostnameVerifier((h, s) -> true);
            c.setConnectTimeout(timeoutMs);
            c.setReadTimeout(timeoutMs);
            return c;
        } catch (Exception e) {
            throw new IOException("HTTPS connect failed: " + e.getMessage(), e);
        }
    }

    private static String readBody(HttpsURLConnection c) throws IOException {
        int code = c.getResponseCode();
        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (in != null) {
            byte[] buf = new byte[16384]; int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            in.close();
        }
        String text = out.toString("UTF-8");
        if (code >= 400) {
            String err = Assets.str(text, "error");
            throw new IOException(err != null ? err : ("HTTP " + code));
        }
        return text;
    }

    /** Mutual-auth pairing with a one-time code; returns a pinned PcLink. */
    static PcLink pair(String host, int port, String code, String deviceName) throws IOException {
        if (!Assets.privateOrTailscaleIp(host)) throw new IOException("PC address must be a private Wi-Fi or Tailscale IP");
        byte[] key = deriveKey(code);
        byte[] nonceBytes = new byte[16];
        new SecureRandom().nextBytes(nonceBytes);
        String clientNonce = Base64.getUrlEncoder().withoutPadding().encodeToString(nonceBytes);
        String[] learned = new String[1];

        HttpsURLConnection c1 = open(host, port, "/v1/pair/start", null, learned, 10_000);
        c1.setRequestMethod("POST");
        c1.setDoOutput(true);
        c1.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = c1.getOutputStream()) {
            o.write(("{\"nonce\":" + Assets.quote(clientNonce) + "}").getBytes(StandardCharsets.UTF_8));
        }
        String r1 = readBody(c1);
        c1.disconnect();

        String serverNonce = Assets.str(r1, "serverNonce");
        String pcProof = Assets.str(r1, "proof");
        String hostName = Assets.str(r1, "hostName");
        if (serverNonce == null || pcProof == null || learned[0] == null) throw new IOException("Invalid pairing response from PC");

        String wantPcProof = hmacB64Url(key, "pc:" + clientNonce + ":" + serverNonce);
        if (!wantPcProof.equals(pcProof)) throw new IOException("Wrong pairing code (PC verification failed)");

        String phoneProof = hmacB64Url(key, "phone:" + clientNonce + ":" + serverNonce);
        HttpsURLConnection c2 = open(host, port, "/v1/pair/finish", learned[0], null, 10_000);
        c2.setRequestMethod("POST");
        c2.setDoOutput(true);
        c2.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = c2.getOutputStream()) {
            String body = "{\"proof\":" + Assets.quote(phoneProof) + ",\"deviceName\":" + Assets.quote(deviceName) + "}";
            o.write(body.getBytes(StandardCharsets.UTF_8));
        }
        String r2 = readBody(c2);
        c2.disconnect();

        String token = Assets.str(r2, "token");
        if (token == null) throw new IOException("PC did not return a pairing token");
        return new PcLink(host, port, learned[0], token, hostName != null ? hostName : host);
    }

    String get(String path, int timeoutMs) throws IOException {
        IOException last = null;
        for (PcLink l : list()) {
            HttpsURLConnection c = null;
            try {
                c = open(l.host, l.port, path, l.fp, null, timeoutMs);
                c.setRequestProperty("Authorization", "Bearer " + l.token);
                return readBody(c);
            } catch (IOException e) { last = e; }
            finally { if (c != null) c.disconnect(); }
        }
        throw last != null ? last : new IOException("No PC reachable");
    }

    String post(String path, String jsonBody, int timeoutMs) throws IOException {
        IOException last = null;
        for (PcLink l : list()) {
            HttpsURLConnection c = null;
            try {
                c = open(l.host, l.port, path, l.fp, null, timeoutMs);
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Authorization", "Bearer " + l.token);
                c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream o = c.getOutputStream()) {
                    o.write((jsonBody == null ? "{}" : jsonBody).getBytes(StandardCharsets.UTF_8));
                }
                return readBody(c);
            } catch (IOException e) { last = e; }
            finally { if (c != null) c.disconnect(); }
        }
        throw last != null ? last : new IOException("No PC reachable");
    }

    void download(String path, OutputStream out, int timeoutMs) throws IOException {
        IOException last = null;
        for (PcLink l : list()) {
            HttpsURLConnection c = null;
            try {
                c = open(l.host, l.port, path, l.fp, null, timeoutMs);
                c.setRequestProperty("Authorization", "Bearer " + l.token);
                if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
                try (InputStream in = c.getInputStream()) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                }
                return;
            } catch (IOException e) { last = e; }
            finally { if (c != null) c.disconnect(); }
        }
        throw last != null ? last : new IOException("No PC reachable");
    }

    /** UDP broadcast discovery on home Wi-Fi (port 8791). */
    static String discoverJson() {
        StringBuilder sb = new StringBuilder("[");
        java.util.Set<String> seen = new java.util.HashSet<>();
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            s.setSoTimeout(350);
            byte[] hello = "{\"type\":\"pdr-hello\"}".getBytes(StandardCharsets.UTF_8);
            long end = System.currentTimeMillis() + 1400;
            for (int r = 0; r < 3 && System.currentTimeMillis() < end; r++) {
                s.send(new DatagramPacket(hello, hello.length, InetAddress.getByName("255.255.255.255"), DISCOVERY_PORT));
                long until = Math.min(end, System.currentTimeMillis() + 450);
                while (System.currentTimeMillis() < until) {
                    byte[] buf = new byte[512];
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    try { s.receive(p); } catch (java.net.SocketTimeoutException t) { continue; }
                    String ip = p.getAddress().getHostAddress();
                    String txt = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
                    if (!txt.contains("\"pdr-pc\"") || !Assets.privateOrTailscaleIp(ip) || !seen.add(ip)) continue;
                    String name = Assets.str(txt, "name");
                    if (sb.length() > 1) sb.append(',');
                    sb.append("{\"host\":").append(Assets.quote(ip)).append(",\"name\":").append(Assets.quote(name != null ? name : ip)).append('}');
                }
            }
        } catch (Exception ignored) { }
        return sb.append(']').toString();
    }
}
