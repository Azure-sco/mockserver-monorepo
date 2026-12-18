import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.BasicConstraints;
import org.bouncycastle.asn1.x509.ExtendedKeyUsage;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.asn1.x509.GeneralName;
import org.bouncycastle.asn1.x509.GeneralNames;
import org.bouncycastle.asn1.x509.KeyPurposeId;
import org.bouncycastle.asn1.x509.KeyUsage;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.mockserver.authentication.basic.BasicAuthenticationCredentials;
import org.mockserver.authentication.basic.PasswordHash;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.AclEntry;
import java.nio.file.attribute.AclEntryPermission;
import java.nio.file.attribute.AclEntryType;
import java.nio.file.attribute.AclFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Date;
import java.util.EnumSet;
import java.util.List;

import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;

/** Run with the MockServer standalone JAR on the classpath, from a private directory outside the checkout. */
public class DashboardSetup {
    public static void main(String[] args) throws Exception {
        if (args.length < 2 || !args[1].matches("[a-zA-Z0-9][a-zA-Z0-9._@-]{0,127}") ||
            Arrays.stream(args).skip(2).anyMatch(a -> !a.equals("--replace") && !a.equals("--local-cert"))) {
            throw new IllegalArgumentException("Usage: DashboardSetup.java <directory> <username> [--local-cert] [--replace]");
        }
        Path dir = Files.createDirectories(Path.of(args[0]).toAbsolutePath());
        Path users = dir.resolve("users.txt");
        String user = args[1];
        List<String> options = Arrays.asList(args);
        boolean replace = options.contains("--replace");
        boolean localCert = options.contains("--local-cert");
        if (localCert && (Files.exists(dir.resolve("tls.key"), NOFOLLOW_LINKS) || Files.exists(dir.resolve("tls.crt"), NOFOLLOW_LINKS))) {
            throw new IllegalArgumentException("Certificate or key already exists. Omit --local-cert to keep it.");
        }
        if (Files.isSymbolicLink(users)) {
            throw new IllegalArgumentException("Refusing to replace a symbolic link");
        }
        String existing = Files.exists(users) ? Files.readString(users) : "";
        boolean found = !existing.isBlank() && BasicAuthenticationCredentials.parse(null, users.toString()).user(user) != null;
        if (found != replace) {
            throw new IllegalArgumentException(found ? "User exists. Use --replace to rotate its password." : "User does not exist. Omit --replace.");
        }
        String hash = passwordHash();
        StringBuilder entries = new StringBuilder();
        for (String line : existing.lines().toList()) {
            String[] fields = line.split(":", 3);
            if (fields[0].trim().equals(user)) {
                line = user + ":" + hash + (fields.length == 3 ? ":" + fields[2] : "");
            }
            entries.append(line).append('\n');
        }
        if (!found) {
            entries.append(user).append(':').append(hash).append('\n');
        }
        if (localCert) {
            createLocalCertificate(dir);
        }
        writePrivate(users, entries.toString());
        System.out.println("Updated users.txt. Restart MockServer to load the changes.");
    }

    private static String passwordHash() throws Exception {
        char[] password = System.console() != null ? System.console().readPassword("New password: ") : null;
        try {
            String value = System.console() == null
                ? new BufferedReader(new InputStreamReader(System.in, UTF_8)).readLine()
                : password == null ? null : new String(password);
            if (value == null || value.isBlank() || value.indexOf(0) >= 0 || value.getBytes(UTF_8).length > 72) {
                throw new IllegalArgumentException("Use a non-empty password of at most 72 UTF-8 bytes without NUL.");
            }
            return PasswordHash.bcrypt(value, 12);
        } finally {
            if (password != null) {
                Arrays.fill(password, '\0');
            }
        }
    }

    private static void writePrivate(Path target, String content) throws Exception {
        Path temp = Files.createTempFile(target.getParent(), ".dashboard-", ".tmp");
        try {
            AclFileAttributeView acl = Files.getFileAttributeView(temp, AclFileAttributeView.class);
            if (acl == null) {
                Files.setPosixFilePermissions(temp, PosixFilePermissions.fromString("rw-------"));
            } else {
                acl.setAcl(List.of(AclEntry.newBuilder().setPrincipal(acl.getOwner()).setType(AclEntryType.ALLOW)
                    .setPermissions(EnumSet.allOf(AclEntryPermission.class)).build()));
            }
            Files.writeString(temp, content);
            Files.move(temp, target, ATOMIC_MOVE, REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    private static void createLocalCertificate(Path dir) throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(3072);
        var keys = generator.generateKeyPair();
        var subject = new X500Name("CN=admin.localhost");
        Instant now = Instant.now();
        var cert = new JcaX509v3CertificateBuilder(subject, new BigInteger(159, new SecureRandom()).setBit(0),
            Date.from(now.minusSeconds(300)), Date.from(now.plusSeconds(90L * 86400)), subject, keys.getPublic())
            .addExtension(Extension.basicConstraints, true, new BasicConstraints(false))
            .addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature | KeyUsage.keyEncipherment))
            .addExtension(Extension.extendedKeyUsage, false, new ExtendedKeyUsage(KeyPurposeId.id_kp_serverAuth))
            .addExtension(Extension.subjectAlternativeName, false, new GeneralNames(new GeneralName[] {
                new GeneralName(GeneralName.dNSName, "admin.localhost"),
                new GeneralName(GeneralName.dNSName, "localhost"),
                new GeneralName(GeneralName.iPAddress, "127.0.0.1")
            })).build(new JcaContentSignerBuilder("SHA256withRSA").build(keys.getPrivate()));
        writePrivate(dir.resolve("tls.key"), pem("PRIVATE KEY", keys.getPrivate().getEncoded()));
        writePrivate(dir.resolve("tls.crt"), pem("CERTIFICATE", cert.getEncoded()));
    }

    private static String pem(String type, byte[] bytes) {
        String encoded = Base64.getMimeEncoder(64, new byte[]{'\n'}).encodeToString(bytes);
        return "-----BEGIN " + type + "-----\n" + encoded + "\n-----END " + type + "-----\n";
    }
}
