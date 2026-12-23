package org.mockserver.authentication;

import io.netty.channel.Channel;
import org.mockserver.authentication.basic.BasicAuthenticationHandler;
import org.mockserver.configuration.Configuration;
import org.mockserver.configuration.ControlPlaneAuthenticationSettings;
import org.mockserver.cors.CORSOriginPolicy;
import org.mockserver.model.Cookie;
import org.mockserver.model.Cookies;
import org.mockserver.model.HttpResponse;
import org.mockserver.model.HttpRequest;

import java.net.URI;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/** Per-server browser sessions. Only a verified identity and scopes survive login. */
public final class DashboardSessions {
    public static final String COOKIE = "__Secure-MockServerSession";
    public static final String LEGACY_COOKIE = "__Host-MockServerSession";
    private static final int MAX_SESSIONS = 1024;
    private static final int MAX_SOCKETS = 32;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Session> sessions = new HashMap<>();
    private final String origin;
    private final String authority;
    private final URI dataOrigin;
    private final long lifetimeNanos;

    private static final class Session {
        final AuthenticationResult identity;
        final long deadline;
        final Set<Channel> sockets = new HashSet<>();

        Session(AuthenticationResult identity, long deadline) {
            this.identity = identity;
            this.deadline = deadline;
        }
    }

    public static DashboardSessions configured(Configuration configuration) {
        String origin = System.getProperty("mockserver.dashboardSessionOrigin");
        if (origin == null) {
            return null;
        }
        ControlPlaneAuthenticationSettings settings = ControlPlaneAuthenticationSettings.of(configuration);
        if (!Boolean.TRUE.equals(settings.controlPlaneBasicAuthenticationRequired())
            || Boolean.TRUE.equals(settings.controlPlaneBasicAuthenticationAllowInsecure())
            || settings.controlPlaneBasicAuthenticationUsersFile() == null
            || settings.controlPlaneBasicAuthenticationUsersFile().isBlank()) {
            throw new IllegalArgumentException("Dashboard sessions require native TLS Basic authentication and a users file");
        }
        return new DashboardSessions(origin, Integer.parseInt(System.getProperty("mockserver.dashboardSessionSeconds", "1800")), System.getProperty("mockserver.dashboardDataOrigin"));
    }

    DashboardSessions(String origin, int seconds) {
        this(origin, seconds, null);
    }

    DashboardSessions(String origin, int seconds, String configuredDataOrigin) {
        URI uri = URI.create(origin);
        if (uri.getHost() == null || uri.getUserInfo() != null || !origin.equals("https://" + uri.getRawAuthority())
            || uri.getPort() == 0 || uri.getPort() > 65535 || seconds < 1 || seconds > 86400) {
            throw new IllegalArgumentException("Expected an HTTPS origin without path and a session duration of 1 to 86400 seconds");
        }
        this.origin = origin;
        this.authority = uri.getRawAuthority();
        this.dataOrigin = dataOrigin(uri, configuredDataOrigin);
        this.lifetimeNanos = TimeUnit.SECONDS.toNanos(seconds);
    }

    private static URI dataOrigin(URI admin, String configured) {
        if (configured == null || configured.equals(admin.toString())) {
            return admin;
        }
        URI data = URI.create(configured);
        String host = data.getHost();
        if (host == null || host.equalsIgnoreCase(admin.getHost()) || host.endsWith(".") || host.contains("%")
            || data.getRawUserInfo() != null || data.getPort() == 0 || data.getPort() > 65535
            || !configured.equals(data.getScheme() + "://" + host + (data.getPort() < 0 ? "" : ":" + data.getPort()))
            || !("https".equals(data.getScheme()) || ("http".equals(data.getScheme())
                && ("localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host) || "[::1]".equals(host))))) {
            throw new IllegalArgumentException("Expected the dashboard origin or a separate HTTPS data origin without path (HTTP allowed for loopback)");
        }
        if (data.getPort() == ("https".equals(data.getScheme()) ? 443 : 80)) {
            return URI.create(data.getScheme() + "://" + host);
        }
        return data;
    }

    public String dataOrigin() {
        return dataOrigin.toString();
    }

    public boolean sharedOrigin() {
        return origin.equals(dataOrigin.toString());
    }

    // Shared-origin requests use ordinary Mock matching, including OPTIONS, without CORS overrides.
    public boolean isDedicatedDashboard(HttpRequest request) {
        return !sharedOrigin() && isDashboardHost(request);
    }

    public boolean isSharedHttps(HttpRequest request) {
        return sharedOrigin() && Boolean.TRUE.equals(request.isSecure()) && isDashboardHost(request);
    }

    public boolean isWorkerScript(HttpRequest request) {
        return isSharedHttps(request) && ("serviceworker".equalsIgnoreCase(request.getFirstHeader("Sec-Fetch-Dest"))
            || "script".equalsIgnoreCase(request.getFirstHeader("Service-Worker")));
    }

    // A mock can return arbitrary HTML and cookies. Keep it from running as the console
    // or replacing its session. Only mutate a per-exchange copy, never the expectation.
    public static HttpResponse sandbox(HttpResponse original) {
        HttpResponse result = original.cloneWithHeaders()
            .withHeader("Content-Security-Policy", "sandbox; default-src 'none'; base-uri 'none'; form-action 'none'")
            .replaceHeader("X-Content-Type-Options", "nosniff")
            .removeHeader("Clear-Site-Data");
        var headers = original.getHeader("Set-Cookie");
        if (!headers.isEmpty()) {
            result.removeHeader("Set-Cookie");
            for (String value : headers) {
                if (!reservedCookie(value.split("=", 2)[0].trim())) {
                    result.withHeader("Set-Cookie", value);
                }
            }
        }
        var cookies = original.getCookieList();
        if (!cookies.isEmpty()) {
            result.withCookies(new Cookies(cookies.stream()
                .filter(cookie -> !reservedCookie(cookie.getName().getValue())).toList()));
        }
        return result;
    }

    private static boolean reservedCookie(String name) {
        return COOKIE.equalsIgnoreCase(name) || LEGACY_COOKIE.equalsIgnoreCase(name);
    }

    public boolean isDataRequest(HttpRequest request) {
        if (sharedOrigin() || !Boolean.valueOf("https".equals(dataOrigin.getScheme())).equals(request.isSecure())
            || !dataOrigin.getRawAuthority().equalsIgnoreCase(CORSOriginPolicy.consistentHost(request.getHeader("Host")))) {
            return false;
        }
        var origins = request.getHeader("Origin");
        return origins.size() == 1 && origin.equals(origins.get(0));
    }

    public String origin() {
        return origin;
    }

    public boolean isDashboardHost(HttpRequest request) {
        return authority.equalsIgnoreCase(CORSOriginPolicy.consistentHost(request.getHeader("Host")));
    }

    // Unsafe requests and WebSocket handshakes require an exact, configured Origin.
    public boolean accepts(HttpRequest request, boolean requireOrigin) {
        if (!Boolean.TRUE.equals(request.isSecure()) || !isDashboardHost(request)) {
            return false;
        }
        var origins = request.getHeader("Origin");
        return origins.isEmpty() ? !requireOrigin : origins.size() == 1 && origin.equals(origins.get(0));
    }

    public boolean usesCookie(HttpRequest request) {
        return request.getHeader("Authorization").isEmpty() && token(request) != null;
    }

    private String token(HttpRequest request) {
        String value = null;
        for (Cookie cookie : request.getCookieList()) {
            if (COOKIE.equals(cookie.getName().getValue())) {
                if (value != null) {
                    return null;
                }
                value = cookie.getValue().getValue();
            }
        }
        return value;
    }

    private Session current(HttpRequest request) {
        String key = token(request);
        Session session = sessions.get(key);
        if (session != null && session.deadline - System.nanoTime() <= 0) {
            revoke(sessions.remove(key));
            return null;
        }
        return session;
    }

    public synchronized AuthenticationResult identity(HttpRequest request) {
        if (!accepts(request, !"GET".equals(request.getMethod().getValue()))) {
            return null;
        }
        Session session = current(request);
        return session == null ? null : session.identity;
    }

    public synchronized String issue(HttpRequest request, AuthenticationResult verified) {
        if (!verified.isAuthenticated() || !BasicAuthenticationHandler.PRINCIPAL_SOURCE.equals(verified.getPrincipalSource())
            || !accepts(request, true)) {
            throw new IllegalArgumentException("Only verified TLS Basic identities can start a dashboard session");
        }
        logout(request);
        long now = System.nanoTime();
        sessions.values().removeIf(session -> {
            if (session.deadline - now > 0) {
                return false;
            }
            revoke(session);
            return true;
        });
        if (sessions.size() >= MAX_SESSIONS) {
            return null;
        }
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String key = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        sessions.put(key, new Session(verified, now + lifetimeNanos));
        return key;
    }

    // Recheck under the logout lock, including the race between authentication and upgrade.
    public synchronized boolean bind(HttpRequest request, Channel channel) {
        if (!accepts(request, true)) {
            return false;
        }
        Session session = current(request);
        if (session == null || session.sockets.size() >= MAX_SOCKETS) {
            return false;
        }
        session.sockets.add(channel);
        var expiry = channel.eventLoop().schedule(() -> {
            synchronized (DashboardSessions.this) {
                if (sessions.values().remove(session)) {
                    revoke(session);
                }
            }
        }, Math.max(0, session.deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
        channel.closeFuture().addListener(done -> {
            expiry.cancel(false);
            synchronized (DashboardSessions.this) {
                session.sockets.remove(channel);
            }
        });
        return true;
    }

    public synchronized AuthenticationResult logout(HttpRequest request) {
        Session removed = sessions.remove(token(request));
        revoke(removed);
        return removed != null && removed.deadline - System.nanoTime() > 0 ? removed.identity : null;
    }

    private void revoke(Session session) {
        if (session != null) {
            Set.copyOf(session.sockets).forEach(Channel::close);
        }
    }

    public synchronized void stop() {
        sessions.values().forEach(this::revoke);
        sessions.clear();
    }
}
