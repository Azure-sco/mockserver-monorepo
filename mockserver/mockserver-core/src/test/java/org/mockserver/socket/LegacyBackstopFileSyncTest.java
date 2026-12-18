package org.mockserver.socket;

import org.junit.Test;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

/**
 * Compatibility snapshots for the legacy client assets restored in upstream issue #2232.
 * This internal build does not host the upstream download URLs. Keep both original
 * snapshots under test resources and check the canonical files byte for byte.
 */
public class LegacyBackstopFileSyncTest {

    /**
     * Each pair is {@code { legacyBackstopRelativePath, canonicalRelativePath }}, both relative to
     * the repository root. The first path points at a test-only snapshot.
     */
    private static final String[][] BACKSTOP_TO_CANONICAL = {
        {
            "mockserver/mockserver-core/src/test/resources/legacy/mockserver-core/src/main/resources/org/mockserver/socket/CertificateAuthorityCertificate.pem",
            "mockserver/mockserver-core/src/main/resources/org/mockserver/socket/CertificateAuthorityCertificate.pem"
        },
        {
            "mockserver/mockserver-core/src/test/resources/legacy/mockserver-integration-testing/src/main/resources/org/mockserver/openapi/openapi_petstore_example.json",
            "mockserver/mockserver-integration-testing/src/main/resources/org/mockserver/openapi/openapi_petstore_example.json"
        }
    };

    @Test
    public void everyLegacyBackstopFileIsByteIdenticalToItsCanonicalCounterpart() throws Exception {
        File repoRoot = locateRepositoryRoot();

        for (String[] pair : BACKSTOP_TO_CANONICAL) {
            Path backstop = repoRoot.toPath().resolve(pair[0]);
            Path canonical = repoRoot.toPath().resolve(pair[1]);

            assertThat(
                "canonical source file is missing (cannot validate backstop) - expected at " + canonical,
                Files.exists(canonical), is(true));

            assertThat(
                "legacy backstop file for issue #2232 is missing - expected at " + backstop
                    + " - re-create it as a byte-identical copy of " + canonical,
                Files.exists(backstop), is(true));

            byte[] backstopBytes = Files.readAllBytes(backstop);
            byte[] canonicalBytes = Files.readAllBytes(canonical);

            assertThat(
                "legacy backstop file for issue #2232 has drifted from its canonical source - "
                    + backstop + " is no longer byte-identical to " + canonical
                    + " - re-sync it from the canonical copy (e.g. `cp " + pair[1] + " " + pair[0] + "`)",
                Arrays.equals(backstopBytes, canonicalBytes), is(true));
        }
    }

    /**
     * Walks up from the module basedir ({@code user.dir} when Surefire runs this module) until it
     * finds the repository root, identified as the directory that contains the canonical
     * {@code mockserver/mockserver-core/.../CertificateAuthorityCertificate.pem} sub-path. This is
     * robust to the exact module the test is launched from.
     */
    private static File locateRepositoryRoot() {
        String canonicalMarker = BACKSTOP_TO_CANONICAL[0][1];
        File current = new File(System.getProperty("user.dir")).getAbsoluteFile();
        while (current != null) {
            if (new File(current, canonicalMarker).isFile()) {
                return current;
            }
            current = current.getParentFile();
        }
        throw new IllegalStateException(
            "could not locate the repository root by walking up from user.dir="
                + System.getProperty("user.dir") + " looking for marker '" + canonicalMarker + "'");
    }
}
