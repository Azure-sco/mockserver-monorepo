package org.mockserver.dashboard;

import org.mockserver.authentication.AuthenticationException;
import org.mockserver.authentication.AuthenticationResult;
import org.mockserver.authentication.DashboardSessions;
import org.mockserver.authentication.basic.BasicAuthenticationHandler;
import org.mockserver.mock.HttpState;
import org.mockserver.model.HttpRequest;
import org.mockserver.model.HttpResponse;
import org.mockserver.responsewriter.ResponseWriter;

import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

import static org.mockserver.model.HttpResponse.response;

/** Only the login entry point and its two immutable assets are public on the configured HTTPS host. */
public final class DashboardLogin {
    private static final Map<String, String> ASSETS = Map.of(
        "/mockserver/login", "text/html",
        "/mockserver/login.js", "application/javascript",
        "/mockserver/login.css", "text/css"
    );
    // Keep the official WebSocket URLs. Never send the session to arbitrary mock paths.
    private static String scopedCookie(String value, String path) {
        return DashboardSessions.COOKIE + "=" + value + "; Path=" + path + "; HttpOnly; Secure; SameSite=Strict";
    }

    private static HttpResponse sessionCookies(String value) {
        return response().withStatusCode(204).withHeader("Set-Cookie",
            scopedCookie(value, HttpState.PATH_PREFIX),
            scopedCookie(value, "/_mockserver_ui_websocket"),
            scopedCookie(value, "/_mockserver_callback_websocket"),
            DashboardSessions.LEGACY_COOKIE + "=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict");
    }

    private DashboardLogin() {
    }

    public static boolean handle(HttpState state, HttpRequest request, ResponseWriter writer) throws IOException {
        DashboardSessions sessions = state.dashboardSessions();
        if (sessions.isWorkerScript(request) && !state.isControlPlaneRequest(request)) {
            // A mock script must never control future navigation to the console.
            send(request, writer, response().withStatusCode(403));
            return true;
        }
        if (sessions.isDedicatedDashboard(request)) {
            request.markControlPlaneRequest();
            if (!state.isControlPlaneRequest(request)) {
                send(request, writer, response().withStatusCode(404));
                return true;
            }
        }
        String path = request.getPath().getValue();
        String method = request.getMethod().getValue();
        boolean entry = "GET".equals(method) && ("/mockserver/dashboard".equals(path)
            || "/mockserver/dashboard/".equals(path) || "/mockserver/dashboard/index.html".equals(path));
        if (entry && ((sessions.identity(request) == null && request.getHeader("Authorization").isEmpty())
            || !sessions.isDashboardHost(request) || !Boolean.TRUE.equals(request.isSecure()))) {
            send(request, writer, response().withStatusCode(303).withHeader("Location", sessions.origin() + "/mockserver/login"));
            return true;
        }
        boolean session = "/mockserver/session".equals(path);
        if (!session && !ASSETS.containsKey(path)) {
            return false;
        }
        request.markControlPlaneRequest();
        if (!sessions.accepts(request, !"GET".equals(method))) {
            send(request, writer, response().withStatusCode(403));
        } else if (session) {
            send(request, writer, handleSession(state, request, method));
        } else if ("GET".equals(method)) {
            String file = path.equals("/mockserver/login") ? "login.html" : path.substring("/mockserver/".length());
            try (InputStream input = DashboardLogin.class.getResourceAsStream("/org/mockserver/dashboard/" + file)) {
                if (input == null) {
                    send(request, writer, response().withStatusCode(404));
                } else {
                    send(request, writer, response().withStatusCode(200).withBody(input.readAllBytes())
                        .withHeader("Content-Type", ASSETS.get(path) + "; charset=utf-8")
                        .withHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"));
                }
            }
        } else {
            send(request, writer, response().withStatusCode(405));
        }
        return true;
    }

    private static HttpResponse handleSession(HttpState state, HttpRequest request, String method) {
        DashboardSessions sessions = state.dashboardSessions();
        if ("GET".equals(method)) {
            return response().withStatusCode(sessions.identity(request) == null ? 401 : 204);
        }
        if (!"1".equals(request.getFirstHeader("X-MockServer-Session"))) {
            return response().withStatusCode(403);
        }
        if ("DELETE".equals(method)) {
            AuthenticationResult identity = sessions.logout(request);
            if (identity != null) {
                state.auditDashboardSession(request, identity, true);
            }
            return sessionCookies("; Max-Age=0");
        }
        if (!"POST".equals(method)) {
            return response().withStatusCode(405);
        }
        if (BasicAuthenticationHandler.hasBasicAuthorization(request)) {
            try {
                var settings = state.controlPlaneAuthenticationSettings();
                AuthenticationResult result = state.getControlPlaneAuthenticationHandler(settings).authenticate(request);
                if (result.isAuthenticated() && BasicAuthenticationHandler.PRINCIPAL_SOURCE.equals(result.getPrincipalSource())) {
                    if (!state.controlPlaneToolAuthorized(settings, result.getScopes(), true, "dashboard")) {
                        state.auditDashboardSession(request, result, false);
                        return response().withStatusCode(403);
                    }
                    String token = sessions.issue(request, result);
                    if (token == null) {
                        return response().withStatusCode(503);
                    }
                    state.auditDashboardSession(request, result, true);
                    return sessionCookies(token);
                }
            } catch (AuthenticationException ignored) {
                // Do not disclose which credential failed or issue a browser Basic challenge.
                return response().withStatusCode(401);
            }
        }
        return response().withStatusCode(401);
    }

    private static void send(HttpRequest request, ResponseWriter writer, HttpResponse result) {
        writer.writeResponse(request, result.withHeader("Cache-Control", "no-store")
            .withHeader("X-Content-Type-Options", "nosniff").withHeader("X-Frame-Options", "DENY"), true);
    }
}
