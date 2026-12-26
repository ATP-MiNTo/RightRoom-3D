fn main() {
    // The built page is embedded in the binary.
    println!("cargo:rerun-if-changed=../apps/web/dist");
    tauri_build::build();
}
