import java.util.ArrayList;
import java.util.List;
import java.util.jar.JarFile;

/** Build-time verification of the standalone server artifact. No runtime dependencies. */
class CheckServerJar {
    public static void main(String[] args) throws Exception {
        try (JarFile jar = new JarFile(args[0])) {
            // Missing natives silently downgrade TLS or epoll. Extra natives need review.
            List<String> expected = new ArrayList<>(List.of(
                "libnetty_tcnative_linux_aarch_64.so",
                "libnetty_tcnative_linux_x86_64.so",
                "libnetty_tcnative_osx_aarch_64.jnilib",
                "libnetty_tcnative_osx_x86_64.jnilib",
                "libnetty_transport_native_epoll_aarch_64.so",
                "libnetty_transport_native_epoll_x86_64.so",
                "netty_tcnative_windows_x86_64.dll"
            ));
            if (args[0].endsWith("-jar-with-dependencies-http3.jar")) {
                expected.addAll(List.of(
                    "libnetty_quiche42_linux_aarch_64.so",
                    "libnetty_quiche42_linux_x86_64.so",
                    "libnetty_quiche42_osx_aarch_64.jnilib",
                    "libnetty_quiche42_osx_x86_64.jnilib",
                    "netty_quiche42_windows_x86_64.dll"
                ));
                expected.sort(String::compareTo);
            }
            String prefix = "META-INF/native/";
            List<String> actual = jar.stream()
                .filter(entry -> !entry.isDirectory() && entry.getName().startsWith(prefix))
                .map(entry -> entry.getName().substring(prefix.length()))
                .sorted().toList();
            if (!actual.equals(expected)) {
                throw new IllegalStateException("Unexpected Netty natives: " + actual + ", expected " + expected);
            }
            for (String asset : List.of("index.html", "login.html", "login.js", "login.css")) {
                var entry = jar.getJarEntry("org/mockserver/dashboard/" + asset);
                if (entry == null || entry.getSize() == 0) {
                    throw new IllegalStateException("Missing Dashboard asset: " + asset);
                }
            }
        }
    }
}
