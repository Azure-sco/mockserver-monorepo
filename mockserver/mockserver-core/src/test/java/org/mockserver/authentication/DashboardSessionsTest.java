package org.mockserver.authentication;

import io.netty.channel.embedded.EmbeddedChannel;
import org.junit.Test;
import org.mockserver.authentication.basic.BasicAuthenticationHandler;
import org.mockserver.configuration.Configuration;
import org.mockserver.logging.MockServerLogger;
import org.mockserver.mock.HttpState;
import org.mockserver.mock.action.http.HttpActionHandler;
import org.mockserver.model.HttpRequest;
import org.mockserver.model.HttpResponse;
import org.mockserver.responsewriter.ResponseWriter;

import java.util.Map;
import java.util.Set;

import static org.junit.Assert.*;
import static org.mockito.Mockito.*;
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
    public void localDataOriginRequiresExactBrowserOriginAndTarget() {
        DashboardSessions local = new DashboardSessions("https://admin.localhost:1080", 60, "http://localhost:1080");
        assertEquals("http://localhost:1080", local.dataOrigin());
        assertFalse(local.sharedOrigin());
        assertTrue(local.isDedicatedDashboard(request("/orders").withHeader("Host", "admin.localhost:1080")));
        HttpRequest data = request("/orders").withMethod("GET").withSecure(false)
            .withHeader("Host", "localhost:1080").withHeader("Origin", local.origin());
        assertTrue(local.isDataRequest(data));
        assertFalse(local.isDataRequest(data.clone().withSecure(true)));
        assertFalse(local.isDataRequest(data.clone().replaceHeader(org.mockserver.model.Header.header("Host", "localhost:1081"))));
        assertFalse(local.isDataRequest(data.clone().replaceHeader(org.mockserver.model.Header.header("Origin", "null"))));
        assertFalse(local.isDataRequest(data.clone().replaceHeader(org.mockserver.model.Header.header("Origin", "https://admin.localhost:1081"))));
        assertFalse(local.isDataRequest(data.clone().withHeader("Origin", "https://other.test")));
        assertFalse(local.isDataRequest(data.clone().withHeader("Host", "other.test")));
    }

    @Test
    public void sharesTheConfiguredOriginWithoutTakingOverBusinessPreflights() {
        assertEquals(ORIGIN, sessions.dataOrigin());
        assertTrue(new DashboardSessions(ORIGIN, 60, ORIGIN).sharedOrigin());
        HttpRequest data = request("/orders").withMethod("OPTIONS").withSecure(true)
            .withHeader("Host", HOST).withHeader("Origin", ORIGIN);
        assertTrue(sessions.isSharedHttps(data));
        assertFalse(sessions.isDedicatedDashboard(data));
        assertFalse(sessions.isDataRequest(data));
        assertFalse(sessions.isSharedHttps(data.clone().withSecure(false)));
        assertTrue(sessions.isWorkerScript(data.clone().withHeader("Sec-Fetch-Dest", "serviceworker")));
        assertFalse(sessions.isWorkerScript(data));
    }

    @Test
    public void isolatesActiveContentAndSessionCookiesWithoutMutatingTheMock() {
        HttpResponse stored = HttpResponse.response().withBody("content")
            .withHeader("Clear-Site-Data", "cookies")
            .withHeader("Set-Cookie", "app=example", DashboardSessions.COOKIE + "=example; Path=/mockserver")
            .withCookie(DashboardSessions.COOKIE, "example").withCookie("region", "east");
        HttpResponse sent = DashboardSessions.sandbox(stored);
        assertEquals("content", sent.getBodyAsString());
        assertTrue(sent.getFirstHeader("Content-Security-Policy").contains("sandbox"));
        assertFalse(sent.containsHeader("Clear-Site-Data"));
        assertEquals(java.util.List.of("app=example"), sent.getHeader("Set-Cookie"));
        assertEquals(1, sent.getCookieList().size());
        assertEquals("region", sent.getCookieList().get(0).getName().getValue());
        assertEquals(2, stored.getCookieList().size());
        assertEquals(2, stored.getHeader("Set-Cookie").size());
        assertFalse(stored.containsHeader("Content-Security-Policy"));
    }

    @Test
    public void validatesExplicitDataOrigins() {
        assertEquals("https://mock.example.test", new DashboardSessions(ORIGIN, 60, "https://mock.example.test").dataOrigin());
        assertEquals("https://mock.example.test", new DashboardSessions(ORIGIN, 60, "https://mock.example.test:443").dataOrigin());
        assertEquals("http://localhost", new DashboardSessions(ORIGIN, 60, "http://localhost:80").dataOrigin());
        for (String invalid : new String[] {ORIGIN + ":1081", "http://mock.example.test", "https://u@host",
            "https://host/path", "https://host?x", "https://host#x", "https://host:65536", "//host", "https://host\"<x>"}) {
            assertThrows(IllegalArgumentException.class, () -> new DashboardSessions(ORIGIN, 60, invalid));
        }
    }

    @Test
    public void answersDashboardPreflightBeforeCrudAndMatchingWithoutEnablingGlobalCors() {
        Configuration config = Configuration.configuration().enableCORSForAllResponses(false).enableCORSForAPI(false);
        MockServerLogger logger = mock(MockServerLogger.class);
        HttpState state = mock(HttpState.class);
        when(state.getMockServerLogger()).thenReturn(logger);
        when(state.getUniqueLoopPreventionHeaderName()).thenReturn("X-Loop");
        when(state.getUniqueLoopPreventionHeaderValue()).thenReturn("local");
        HttpRequest options = request("/orders").withMethod("OPTIONS").withHeader("Origin", ORIGIN)
            .withHeader("Access-Control-Request-Method", "POST")
            .withHeader("Access-Control-Request-Headers", "authorization, content-type");
        when(state.dashboardDataRequestOrigin(options)).thenReturn(ORIGIN);
        class CapturingWriter extends ResponseWriter {
            HttpResponse sent;

            CapturingWriter() {
                super(config, logger);
            }

            @Override
            public void sendResponse(HttpRequest request, HttpResponse response) {
                sent = response;
            }
        }
        CapturingWriter writer = new CapturingWriter();
        new HttpActionHandler(config, null, state, null, null)
            .processAction(options, writer, null, Set.of(), false, true);
        verify(state, never()).getCrudDispatcher();
        verify(state, never()).firstMatchingExpectation(any());
        assertEquals(Integer.valueOf(200), writer.sent.getStatusCode());
        assertEquals(ORIGIN, writer.sent.getFirstHeader("Access-Control-Allow-Origin"));
        assertEquals("POST", writer.sent.getFirstHeader("Access-Control-Allow-Methods"));
        assertEquals("authorization, content-type", writer.sent.getFirstHeader("Access-Control-Allow-Headers"));
        assertFalse(config.enableCORSForAPI());
        assertFalse(config.enableCORSForAllResponses());

        HttpRequest post = request("/orders").withMethod("POST").withHeader("Origin", ORIGIN);
        CapturingWriter actual = new CapturingWriter();
        actual.allowDashboardOrigin(ORIGIN);
        actual.writeResponse(post, HttpResponse.response(), false);
        assertEquals(ORIGIN, actual.sent.getFirstHeader("Access-Control-Allow-Origin"));
        assertEquals("", actual.sent.getFirstHeader("Access-Control-Allow-Credentials"));
        CapturingWriter explicit = new CapturingWriter();
        explicit.allowDashboardOrigin(ORIGIN);
        explicit.writeResponse(post, HttpResponse.response().withHeader("Access-Control-Allow-Origin", "https://app.example"), false);
        assertEquals("https://app.example", explicit.sent.getFirstHeader("Access-Control-Allow-Origin"));
        CapturingWriter ordinary = new CapturingWriter();
        ordinary.writeResponse(post, HttpResponse.response(), false);
        assertEquals("", ordinary.sent.getFirstHeader("Access-Control-Allow-Origin"));

        config.enableCORSForAllResponses(true).corsAllowOrigin("https://other.example");
        writer.writeDataPlanePreflightResponse(options);
        assertFalse(writer.sent.containsHeader("Access-Control-Allow-Origin"));
        config.corsAllowOrigin(ORIGIN).corsAllowMethods("GET, PUT");
        writer.writeDataPlanePreflightResponse(options);
        assertFalse(writer.sent.containsHeader("Access-Control-Allow-Origin"));
        config.corsAllowMethods("GET, POST");
        writer.writeDataPlanePreflightResponse(options);
        assertEquals(ORIGIN, writer.sent.getFirstHeader("Access-Control-Allow-Origin"));
    }

    @Test
    public void rejectsInvalidStartupValues() {
        assertThrows(IllegalArgumentException.class, () -> new DashboardSessions("http://" + HOST, 60));
        assertThrows(IllegalArgumentException.class, () -> new DashboardSessions(ORIGIN + "/app", 60));
        assertThrows(IllegalArgumentException.class, () -> new DashboardSessions(ORIGIN, 0));
    }
}
