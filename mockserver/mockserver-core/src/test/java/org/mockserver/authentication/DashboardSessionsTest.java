package org.mockserver.authentication;

import io.netty.channel.embedded.EmbeddedChannel;
import org.junit.Test;
import org.mockserver.authentication.basic.BasicAuthenticationHandler;
import org.mockserver.model.HttpRequest;

import java.util.Map;
import java.util.Set;

import static org.junit.Assert.*;
import static org.mockserver.model.HttpRequest.request;

public class DashboardSessionsTest {
    private static final String HOST = "admin.example.test";
    private static final String ORIGIN = "https://" + HOST;
    private final DashboardSessions sessions = new DashboardSessions(ORIGIN, 60);
    private final AuthenticationResult user = AuthenticationResult.authenticated("reader",
        BasicAuthenticationHandler.PRINCIPAL_SOURCE, Map.of(), Set.of("readers"));

    private HttpRequest login() {
        return request().withSecure(true).withMethod("POST").withHeader("Host", HOST).withHeader("Origin", ORIGIN);
    }

    private HttpRequest browser(String token) {
        return request().withSecure(true).withMethod("GET").withHeader("Host", HOST)
            .withCookie(DashboardSessions.COOKIE, token);
    }

    @Test
    public void retainsScopesAndRequiresTlsHostAndOriginForCookieWrites() {
        String token = sessions.issue(login(), user);
        assertSame(user, sessions.identity(browser(token)));
        assertNull(sessions.identity(browser(token).withSecure(false)));
        assertNull(sessions.identity(browser(token).withHeader("Host", "other.test")));
        assertNull(sessions.identity(browser(token).withHeader("Origin", "null")));
        assertNull(sessions.identity(browser(token).withMethod("PUT")));
        assertSame(user, sessions.identity(browser(token).withMethod("PUT").withHeader("Origin", ORIGIN)));
        assertFalse(sessions.usesCookie(browser(token).withHeader("Authorization", "Bearer unrelated")));
        assertThrows(IllegalArgumentException.class, () -> sessions.issue(login(), AuthenticationResult.unauthenticated()));
    }

    @Test
    public void rotationLogoutAndShutdownRevokeConnections() {
        String first = sessions.issue(login(), user);
        EmbeddedChannel socket = new EmbeddedChannel();
        try {
            assertFalse(sessions.bind(browser(first), socket));
            assertTrue(sessions.bind(browser(first).withHeader("Origin", ORIGIN), socket));
            String second = sessions.issue(login().withCookie(DashboardSessions.COOKIE, first), user);
            assertNotEquals(first, second);
            assertFalse(socket.isOpen());
            assertNull(sessions.identity(browser(first)));
            assertFalse(sessions.bind(browser(first).withHeader("Origin", ORIGIN), socket));
            sessions.logout(browser(second));
            assertNull(sessions.identity(browser(second)));
            String third = sessions.issue(login(), user);
            sessions.stop();
            assertNull(sessions.identity(browser(third)));
        } finally {
            socket.finishAndReleaseAll();
        }
    }

    @Test
    public void rejectsInvalidStartupValues() {
        assertThrows(IllegalArgumentException.class, () -> new DashboardSessions("http://" + HOST, 60));
        assertThrows(IllegalArgumentException.class, () -> new DashboardSessions(ORIGIN + "/app", 60));
        assertThrows(IllegalArgumentException.class, () -> new DashboardSessions(ORIGIN, 0));
    }
}
