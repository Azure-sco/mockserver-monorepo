package org.mockserver.openapi;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import org.junit.Test;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.TreeSet;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

/**
 * Compare the REST contract checked into the internal documentation with the copy
 * served by the running server. Both describe the same API and must stay byte-identical.
 */
public class OpenApiSpecSyncTest {

    /**
     * The copy bundled into the jar and served at runtime. Also the marker used to locate the
     * repository root.
     */
    private static final String EMBEDDED_SPEC =
        "mockserver/mockserver-core/src/main/resources/org/mockserver/openapi/mock-server-openapi-embedded-model.yaml";

    /**
     * The internal API contract used for documentation and integration.
     */
    private static final String DOCUMENTED_SPEC =
        "mockserver/docs/mockserver-openapi.yaml";

    @Test
    public void embeddedOpenApiSpecIsByteIdenticalToThePublishedWebsiteSpec() throws Exception {
        Path repoRoot = locateRepositoryRoot().toPath();
        Path embedded = repoRoot.resolve(EMBEDDED_SPEC);
        Path website = repoRoot.resolve(DOCUMENTED_SPEC);

        assertThat("embedded OpenAPI spec is missing - expected at " + embedded,
            Files.exists(embedded), is(true));
        assertThat("website OpenAPI spec is missing - expected at " + website,
            Files.exists(website), is(true));

        byte[] embeddedBytes = Files.readAllBytes(embedded);
        byte[] websiteBytes = Files.readAllBytes(website);

        assertThat(
            driftDescription(embeddedBytes, websiteBytes),
            Arrays.equals(embeddedBytes, websiteBytes), is(true));
    }

    /**
     * Builds the failure message. Structural differences are reported first because they are what a
     * reader needs: a missing path means the running server does not describe an endpoint it
     * implements, and a missing schema means it does not describe a field it accepts.
     */
    private static String driftDescription(byte[] embeddedBytes, byte[] websiteBytes) throws Exception {
        StringBuilder message = new StringBuilder()
            .append("the two copies of the MockServer OpenAPI spec have drifted apart\n")
            .append("  embedded (served at GET /mockserver/openapi.yaml, uploaded to SwaggerHub): ")
            .append(EMBEDDED_SPEC).append('\n')
            .append("  document (internal API contract):                      ")
            .append(DOCUMENTED_SPEC).append('\n');

        ObjectMapper yaml = new ObjectMapper(new YAMLFactory());
        JsonNode embeddedSpec = yaml.readTree(embeddedBytes);
        JsonNode websiteSpec = yaml.readTree(websiteBytes);

        appendDifference(message, "paths", fieldNames(embeddedSpec.path("paths")), fieldNames(websiteSpec.path("paths")));
        appendDifference(message, "schemas",
            fieldNames(embeddedSpec.path("components").path("schemas")),
            fieldNames(websiteSpec.path("components").path("schemas")));

        return message
            .append("\nboth files must describe exactly one API. Reconcile them and copy the")
            .append(" reconciled spec to both paths.")
            .toString();
    }

    private static void appendDifference(StringBuilder message, String label, Set<String> embedded, Set<String> website) {
        Set<String> embeddedOnly = new TreeSet<>(embedded);
        embeddedOnly.removeAll(website);
        Set<String> websiteOnly = new TreeSet<>(website);
        websiteOnly.removeAll(embedded);

        if (embeddedOnly.isEmpty() && websiteOnly.isEmpty()) {
            message.append("  ").append(label).append(": same set (").append(embedded.size())
                .append(") - the difference is in their detail, not their names\n");
            return;
        }
        if (!websiteOnly.isEmpty()) {
            message.append("  ").append(label).append(" missing from the EMBEDDED spec (")
                .append(websiteOnly.size()).append(" of ").append(website.size())
                .append(" - the running server does not describe these): ").append(websiteOnly).append('\n');
        }
        if (!embeddedOnly.isEmpty()) {
            message.append("  ").append(label).append(" missing from the WEBSITE spec (")
                .append(embeddedOnly.size()).append(" of ").append(embedded.size())
                .append(" - the published collections do not cover these): ").append(embeddedOnly).append('\n');
        }
    }

    private static Set<String> fieldNames(JsonNode node) {
        Set<String> names = new LinkedHashSet<>();
        for (Iterator<String> iterator = node.fieldNames(); iterator.hasNext(); ) {
            names.add(iterator.next());
        }
        return names;
    }

    /**
     * Walks up from the module basedir ({@code user.dir} when Surefire runs this module) until it
     * finds the directory containing the embedded spec, which identifies the repository root.
     */
    private static File locateRepositoryRoot() {
        File current = new File(System.getProperty("user.dir")).getAbsoluteFile();
        while (current != null) {
            if (new File(current, EMBEDDED_SPEC).isFile()) {
                return current;
            }
            current = current.getParentFile();
        }
        throw new IllegalStateException(
            "could not locate the repository root by walking up from user.dir="
                + System.getProperty("user.dir") + " looking for marker '" + EMBEDDED_SPEC + "'");
    }
}
