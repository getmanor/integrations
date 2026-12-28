# Compare the three clients

Run these commands from the repository root. For the optional native examples, use a Swift toolchain with Foundation, Kotlin/JVM and a local [org.json](https://github.com/stleary/JSON-java) JAR. Set JSON_JAR to its path. The Kotlin example has been checked with org.json 20240303. No phone or emulator is required.

```sh
out=$(mktemp -d)
node demo.mjs > "$out/data.json"
node preview.mjs > "$out/web.txt"
swiftc clients/SwitchPreview.swift -o "$out/preview"
"$out/preview" < "$out/data.json" > "$out/swift.txt"
kotlinc -cp "$JSON_JAR" clients/SwitchPreview.kt -d "$out/model.jar"
kotlin -cp "$out/model.jar:$JSON_JAR" SwitchPreviewKt < "$out/data.json" > "$out/kotlin.txt"
diff -u "$out/web.txt" "$out/swift.txt"
diff -u "$out/web.txt" "$out/kotlin.txt"
```

Both comparisons should print nothing. These command-line examples show what each client would display for the same data. They exercise neither the store apps nor real device transport.
